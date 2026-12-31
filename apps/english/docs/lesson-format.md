# Lesson format

One lesson = a reading text plus a listening scene on the same theme and level. Lessons are written as plain text and
imported; the importer checks everything and refuses the whole file if one thing is wrong.

```bash
node scripts/import-lessons.mjs --check my-lessons.txt   # check only
node scripts/import-lessons.mjs my-lessons.txt           # write to ~/personal/english-data
```

The audio service notices new or changed scenes within seconds and renders them (about a quarter of real time with Kokoro, two to three minutes per scene with Nano).
Editing anything that isn't heard (questions, notes) does not trigger a render.

```
@@ slug || level || topic || title || one-line summary
Paragraph one, on one line.
Paragraph two.
#g grammar point (vi) || exact quote from the text || explanation (vi)
#v word as it appears in the text || dictionary form || meaning (vi)
#n how it is written || how people really say it || note (vi)
#q question || option || *correct option || option || option || > why
@listen title || place || where it happens || one-line summary || engine=nano
#c id || Name || role || voice || via=phone pace=0.95 mood=calm
*door
id: What they say.
id[gap=-0.2,pace=1.1,via=far]: What they say. [laugh]
#p phrase from the scene || meaning (vi)
#q question || option || *correct option || option || > why
```

- **Slug**: `b1-18-short-name`. The number sets the order inside a level.
- **Minimum**: 2 `#g`, 6 `#v`, 2 `#n`, 3 `#q`; for the scene 12 lines, 2 people, 4 `#p`, 3 `#q`.
  Words per text: A2 150-340, B1 230-480, B2 300-620, C1 380-800.
- **Places, effects**: the keys of `PLACES` and `SFX` in `audio/scenes.py`. `*door` drops an effect between two lines.
- **Voices**: listed in `audio/Dockerfile`. `af_`/`am_` American woman/man, `bf_`/`bm_` British. One voice per person.
- **`engine`**: leave it out for Kokoro (steady, fast to render), `engine=nano` for Chatterbox Nano (more feeling, can
  laugh, about 5 s of work per line). Any line Nano misreads four times is read by Kokoro in the same voice.
- **`mood`** (Nano): `lively` by default, `calm` for quiet or older people and announcers.
- **Sounds** (Nano): `[laugh] [chuckle] [sigh] [gasp] [groan] [sniff] [cough] [clear throat] [shush]`, right after the
  words they follow. They are heard, never shown. Two or three per scene is plenty.
- **`via`**: `phone`, `pa` (loudspeaker), `radio`, `far` (another room), for a person or a single line.
- **`gap`**: seconds before a line; leave it out for a natural pause, negative to cut in, above 0.6 for a loaded silence.
- **`pace`**: speed relative to the level.

What makes a scene sound real: contractions, short turns, people who interrupt or react ("No way", "Hang on"), one
thing going wrong, and a place you can hear. Avoid written laughter ("haha") and square brackets in speech.
