# Record your own DawaGhar narration

Both judge cuts already have a complete narration. Choose one picture edit before recording. The screen actions follow the natural pace of that language.

| Picture edit | Full recording length | Script | Built-in phone query |
| --- | --- | --- | --- |
| [Hinglish film](../submit/DawaGhar-Hinglish.mp4) | 4:28.38 | [Roman Hinglish script](Hinglish-script.md) | 0:52.64–0:55.89 |
| [English film](../submit/DawaGhar-English.mp4) | 4:40.42 | [English script](English-script.md) | 1:01.17–1:04.42 |

## Record

1. Open the chosen film in a video or audio editor. Put the playhead at zero and add a new microphone track. Listen on headphones. Use the matching script to rehearse once with the existing narrator, then mute the original soundtrack while recording.
2. Talk as if you are showing the phone to a family member. Let “₹36, ₹64 and ₹72” land. The next screen needs time to show why the ₹36 offer qualifies. Keep the pause marked for Meera’s short Hindi query. The supplied sound bed includes the phone voice and score.
3. Export just your microphone track, from time zero to the full recording length above, including the opening and closing pauses. Use PCM WAV, preferably mono, 48 kHz, 16- or 24-bit. A recording that finishes early can be padded in the editor. Leave the cues in place so the phone actions stay in sync.

## Make the new MP4

Open PowerShell in this folder with Python and FFmpeg installed. Pick the matching command.

```powershell
python voiceover.py hinglish "my-take.wav" "DawaGhar-my-Hinglish.mp4"
python voiceover.py english "my-take.wav" "DawaGhar-my-English.mp4"
```

In the standalone kit, put the matching judge MP4 beside the script, or pass `--film "C:\path\DawaGhar-English.mp4"`. For a portable FFmpeg installation append `--ffmpeg "C:\path\ffmpeg.exe"`. The tool writes a new file, adds the score and phone query, and copies the original picture, subtitle tracks and chapters. Listen through the price comparison, phone query and last line before choosing the file to upload.

The optional subtitles in this folder carry English and Hindi on each picture timeline. The Roman Hinglish script follows the spoken performance. The original cuts use generated studio narration and an original instrumental score. [Speech generation](https://ai.google.dev/gemini-api/docs/speech-generation)
