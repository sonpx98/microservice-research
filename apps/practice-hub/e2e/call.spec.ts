import { expect, test, type Page } from "@playwright/test";
import { registerUser, uniq } from "./helpers";

// macOS Chromium's synthetic audio device hangs getUserMedia (a platform bug), so each page gets
// a fake microphone: an oscillator piped into a MediaStream. The WebRTC handshake
// (offer/answer/ICE/ontrack) is real; only the capture device is stubbed.
async function fakeMic(page: Page) {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      const ctx = new AudioContext();
      const osc = ctx.createOscillator();
      const out = ctx.createMediaStreamDestination();
      osc.connect(out);
      osc.start();
      return out.stream;
    };
  });
}

test("A calls B, both connect with a live remote stream, then hang up", async ({ browser }) => {
  const ctxA = await browser.newContext({ permissions: ["microphone"] });
  const ctxB = await browser.newContext({ permissions: ["microphone"] });
  const a = await ctxA.newPage();
  const b = await ctxB.newPage();
  await fakeMic(a);
  await fakeMic(b);
  const nameA = uniq();
  const nameB = uniq();

  await registerUser(a, nameA);
  await registerUser(b, nameB);
  await expect(a.getByText(nameB)).toBeVisible(); // B is online for A to call

  // A clicks the call button on B's presence row (button title="Call <name>")
  await a.locator(`button[title="Call ${nameB}"]`).click();

  // B gets the incoming prompt and accepts
  await expect(b.getByText(/incoming call/i)).toBeVisible();
  await b.getByRole("button", { name: /accept/i }).click();

  // both reach in-call: the remote <audio> receives a MediaStream (handshake succeeded)
  for (const p of [a, b]) {
    await expect(p.getByText("In call")).toBeVisible({ timeout: 15_000 });
    await expect
      .poll(() => p.locator("audio.call-audio").evaluate((el: HTMLAudioElement) => Boolean(el.srcObject)), { timeout: 15_000 })
      .toBe(true);
  }

  // A hangs up → the call UI closes on A's side
  await a.getByRole("button", { name: /hang up/i }).click();
  await expect(a.locator("audio.call-audio")).toHaveCount(0);

  await ctxA.close();
  await ctxB.close();
});
