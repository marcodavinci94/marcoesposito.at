# marcoesposito.at

Personal placeholder website for marcoesposito.at.

Hosted via GitHub Pages, proxied through Cloudflare.

## Stack
- Single static `index.html`
- No build step
- No dependencies

## /glassworld

Passwortgeschützter Prototyp für das Glassworld-Projekt. Das Repo ist
öffentlich, deshalb liegt der Inhalt nur verschlüsselt in
`glassworld/index.html` (AES-256-GCM, Schlüssel per PBKDF2-SHA256 mit
1.000.000 Runden). Entschlüsselt wird erst im Browser, nach Eingabe des
Passworts. Weder das Passwort noch der Klartext stehen im Repo.

Inhalt ändern (Klartext-Ordner immer außerhalb des Repos):

```bash
GW_PASSWORD='…' node tools/encrypt-glassworld.mjs decrypt ../glassworld-src
# story.html, story.css, story.js bearbeiten
GW_PASSWORD='…' node tools/encrypt-glassworld.mjs encrypt ../glassworld-src
```

Für ein neues Passwort mit dem alten entschlüsseln und mit dem neuen
verschlüsseln. Ältere Versionen bleiben in der Git-Historie und lassen
sich mit dem alten Passwort weiterhin öffnen.
