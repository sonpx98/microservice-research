import { useEffect, useRef } from "react";
import { useCall } from "../call";

const TITLE = {
  incoming: "Incoming call",
  calling: "Calling…",
  connecting: "Connecting…",
  "in-call": "In call",
} as const;

export function CallPanel() {
  const callStatus = useCall((s) => s.callStatus);
  const peerName = useCall((s) => s.peerName);
  const remoteStream = useCall((s) => s.remoteStream);
  const micOn = useCall((s) => s.micOn);
  const acceptCall = useCall((s) => s.acceptCall);
  const rejectCall = useCall((s) => s.rejectCall);
  const endCall = useCall((s) => s.endCall);
  const toggleMic = useCall((s) => s.toggleMic);

  const audioRef = useRef<HTMLAudioElement>(null);
  useEffect(() => {
    if (audioRef.current) audioRef.current.srcObject = remoteStream;
  }, [remoteStream, callStatus]);

  if (callStatus === "idle") return null;

  return (
    <div className="call-overlay">
      <div className="call-card">
        <h2>{TITLE[callStatus]}</h2>
        <p>{callStatus === "incoming" ? `${peerName} is calling…` : peerName}</p>
        {callStatus === "in-call" && <audio ref={audioRef} autoPlay className="call-audio" />}
        <div className="call-actions">
          {callStatus === "incoming" && (
            <>
              <button className="accept" onClick={acceptCall}>Accept</button>
              <button className="hangup" onClick={rejectCall}>Decline</button>
            </>
          )}
          {(callStatus === "calling" || callStatus === "connecting") && (
            <button className="hangup" onClick={() => endCall()}>Cancel</button>
          )}
          {callStatus === "in-call" && (
            <>
              <button data-off={!micOn} onClick={toggleMic}>{micOn ? "Mute" : "Unmute"}</button>
              <button className="hangup" onClick={() => endCall()}>Hang up</button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
