# Liberate - La notte

Sopravvivi dalle 12 alle 6 nella casetta nel bosco. Apri `project.godot` con Godot 4.7+ e premi F5. La mappa è in `main.tscn`, modificabile nell’editor.

- WASD muovi, Shift corri, mouse guarda
- E: usa porte (pulsanti rossi), telecamere (schermo sul tavolo); tienilo premuto al generatore per ricaricare
- F: torcia. Puntata addosso a thisMen per due secondi lo scaccia
- R: ricomincia a fine partita

I suoni si rigenerano con `python3 tools/gen_sfx.py`.

Il generatore è fuori, a destra in fondo. Suoni e texture in `assets/sfx` e `assets/gen` sono generati da script. Le texture PBR 2048×2048 si rigenerano con `python3 tools/gen_textures.py`.
