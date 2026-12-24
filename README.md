# Yolo-Wallpapers

A full-screen wallpaper slideshow for PC and phone: 4K, 5K and 8K pictures from [Wallhaven](https://wallhaven.cc). The app shows safe-for-work pictures only, and you don't need an API key.

```bash
npm start            # http://localhost:5195  (Node 18+, no dependencies)
```

- **Slideshow:** crossfade with an optional slow zoom, changing every 5 s to 5 min. The next picture loads in the background, so there are no blank screens.
- **PC and phone:** *Auto* picks landscape wallpapers on a PC and tall (9:16 to 9:21) ones on a phone. It switches when you turn the phone.
- **Quality:** HD, 4K, 5K or 8K, meaning at least that many pixels.
- **Choosing pictures:** search, collections (Nature, Space, Cars, City…), order (Popular, Top, New, Random), and kinds (General, Anime, People).
- **Fill / fit:** *Fit* shows the whole picture on a blurred background.
- **Download:** the original file.
- **Browse:** a grid of thumbnails.
- **Keys:** ← → next · Space play/pause · F full screen · G browse · S settings · Z fill/fit · D download · I hide info · / search
- **Phone:** swipe to change the picture and tap to show the controls. The screen stays on while the slideshow plays.

## On your phone

Phone and PC must be on the same Wi-Fi. Open `http://<your PC's address>:5195`.

On Windows, allow the port once (PowerShell as administrator):

```powershell
New-NetFirewallRule -DisplayName "Yolo-Wallpapers" -Direction Inbound -Protocol TCP -LocalPort 5195 -Action Allow -Profile Private
```

For true full screen:
- **Android:** tap the full-screen button, or use Chrome's menu → *Add to Home screen*.
- **iPhone:** Share → *Add to Home Screen*, then open the app from there. Safari doesn't allow full screen inside a normal tab.

8K files are 10–30 MB each. On mobile data, choose HD or 4K.

## Rights

Wallhaven's pictures belong to the people who made them. Using one as your own wallpaper is fine. For anything else, follow the source link and ask the creator.
