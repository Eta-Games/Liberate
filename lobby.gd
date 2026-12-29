extends CanvasLayer
# Pre-lobby e comandi di partita del Centralinista.
signal toggled

const PORT := 3000
const PUBLIC := "user://public.txt"

var net: Node
var state := {}
var pid := -1
var invite := ""
var signature := ""
var panel := PanelContainer.new()
var info := Label.new()
var address := LineEdit.new()
var link := LineEdit.new()
var coords := LineEdit.new()
var settings := VBoxContainer.new()
var dynamic := VBoxContainer.new()
var spins := {}

func _ready():
	layer = 4
	panel.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT, Control.PRESET_MODE_MINSIZE, 60)
	add_child(panel)
	var scroll := ScrollContainer.new()
	panel.add_child(scroll)
	var box := VBoxContainer.new()
	box.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	scroll.add_child(box)
	var top := row(box)
	button(top, "Crea partita", create)
	button(top, "Chiudi [F2]", toggle)
	info.text = "Crea una partita, oppure chiudi per giocare da solo."
	info.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	box.add_child(info)
	box.add_child(settings)
	address.placeholder_text = "Indirizzo per i telefoni (https del tunnel)"
	if FileAccess.file_exists(PUBLIC):
		address.text = FileAccess.get_file_as_string(PUBLIC)
	address.text_changed.connect(func(text: String):
		FileAccess.open(PUBLIC, FileAccess.WRITE).store_string(text)
		show_link())
	settings.add_child(address)
	link.editable = false
	settings.add_child(link)
	button(settings, "Copia link d'invito", func(): DisplayServer.clipboard_set(link.text))
	var values := row(settings)
	for item in [["radius", "Raggio m", 20, 5000, 100], ["props", "Prop", 0, 50, 6], ["roundMinutes", "Minuti", 1, 360, 30]]:
		var label := Label.new()
		label.text = item[1]
		values.add_child(label)
		var spin := SpinBox.new()
		spin.min_value = item[2]
		spin.max_value = item[3]
		spin.value = item[4]
		values.add_child(spin)
		spins[item[0]] = spin
	button(values, "Salva", func():
		var data := {}
		for key in spins:
			data[key] = int(spins[key].value)
		net.act("LOBBY_SETTINGS", data))
	var gps := row(settings)
	button(gps, "Chiedi GPS ai telefoni", func(): net.send({"type": "gps_request"}))
	coords.placeholder_text = "oppure: lat, lon"
	coords.custom_minimum_size.x = 300
	gps.add_child(coords)
	button(gps, "Imposta base", func():
		var parts := coords.text.split(",")
		if parts.size() == 2:
			net.act("SET_ORIGIN", {"lat": float(parts[0]), "lon": float(parts[1]), "source": "manual"}))
	settings.hide()
	box.add_child(dynamic)

func row(parent: Node) -> HBoxContainer:
	var line := HBoxContainer.new()
	parent.add_child(line)
	return line

func button(parent: Node, text: String, action: Callable) -> Button:
	var b := Button.new()
	b.text = text
	b.pressed.connect(action)
	parent.add_child(b)
	return b

func toggle():
	panel.visible = not panel.visible
	toggled.emit()

# Avvia il server se non sta già girando su questo PC.
func ensure_server() -> bool:
	net.base = "http://127.0.0.1:%d" % PORT
	if (await net.fetch("/session"))[0] != 0:
		return true
	if pid <= 0 or not OS.is_process_running(pid):
		var problem := check_server()
		if problem != "":
			return fail(problem)
		OS.set_environment("DB_PATH", ProjectSettings.globalize_path("user://game.sqlite"))
		pid = OS.create_process("node", [ProjectSettings.globalize_path("res://server/src/server.js")])
		if pid <= 0:
			return fail("Impossibile avviare node.")
	var start := Time.get_ticks_msec()
	while Time.get_ticks_msec() - start < 30000:
		await get_tree().create_timer(0.5).timeout
		if (await net.fetch("/session"))[0] != 0:
			return true
		if not OS.is_process_running(pid):
			return fail("Il server si è chiuso subito. Lancia «npm start» nella cartella server per vedere l'errore.")
		info.text = "Avvio del server... %d s" % ((Time.get_ticks_msec() - start) / 1000)
	return fail("Il server non risponde sulla porta %d. Lancia «npm start» nella cartella server." % PORT)

# Prova Node e le librerie prima di lanciare il server, così l'errore si vede.
func check_server() -> String:
	var folder := ProjectSettings.globalize_path("res://server/")
	if not DirAccess.dir_exists_absolute(folder + "node_modules/ws"):
		return "Mancano le librerie: apri un terminale in %s e lancia «npm install»." % folder
	var output: Array = []
	var test := "const r=require('module').createRequire(process.argv[1]+'package.json');require('node:sqlite');r('sharp');r('onnxruntime-node')"
	var code := OS.execute("node", ["-e", test, folder], output, true)
	if code == -1:
		return "Node non trovato: installalo (22.13 o più nuovo) e riavvia Godot."
	if code != 0:
		return "Errore di Node:\n" + str(output[0]).right(600)
	return ""

func fail(text: String) -> bool:
	info.text = text
	push_error(text)
	return false

func create():
	info.text = "Avvio del server..."
	if not await ensure_server():
		return
	var result: Array = await net.fetch("/rooms", HTTPClient.METHOD_POST, "{}")
	if result[0] != 201:
		info.text = "Impossibile creare la partita"
		return
	var room: Dictionary = JSON.parse_string(result[1].get_string_from_utf8())
	net.link(net.base + "#" + room.token)

func load_invite():
	var result: Array = await net.fetch("/invite")
	if result[0] != 200:
		return
	var data: Dictionary = JSON.parse_string(result[1].get_string_from_utf8())
	invite = data.invite
	if address.text == "":
		var local: Array = data.addresses
		address.text = data.publicBase if data.publicBase else "http://%s:%d" % [local[0] if local else "127.0.0.1", PORT]
	show_link()

func show_link():
	link.text = address.text.trim_suffix("/") + "/join/" + invite if invite else ""

func apply(value: Dictionary):
	var was: String = state.game.phase if state else ""
	var old_id: String = state.game.id if state else ""
	state = value
	var game: Dictionary = state.game
	var lobby: bool = game.phase == "LOBBY"
	if game.id != old_id:
		load_invite()
	elif was == "LOBBY" and not lobby and panel.visible:
		toggle()
	settings.visible = lobby
	var flow: Dictionary = state.flow if state.get("flow") else {}
	info.text = "Lobby: %d telefoni online - base GPS %s" % [phones().size(), "pronta" if game.origin_set else "mancante"] if lobby else \
		"%s - %s - %s crediti" % [game.phase, flow.get("stage", ""), str(int(game.get("wallet", 0)))]
	var next := JSON.stringify([game.phase, game.get("host_change_target"), flow.get("stage"), flow.get("ballot") != null,
		state.players.map(func(p): return [p.id, p.name, p.alive, p.pending, p.inside_base, p.id in net.online])])
	if next != signature:
		signature = next
		rebuild(flow)

func phones() -> Array:
	return state.players.filter(func(p): return p.id in net.online and p.id != state.me.id)

func rebuild(flow: Dictionary):
	for child in dynamic.get_children():
		child.queue_free()
	var game: Dictionary = state.game
	var lobby: bool = game.phase == "LOBBY"
	for p in state.players:
		var line := row(dynamic)
		var label := Label.new()
		label.text = "%s  %s%s%s" % [p.name, "online" if p.id in net.online else "offline",
			"" if int(p.alive) == 1 or lobby else ", eliminato", ", alla base" if int(p.inside_base) == 1 else ""]
		label.custom_minimum_size.x = 360
		line.add_child(label)
		if p.id == state.me.id:
			continue
		if lobby:
			button(line, "Banna", func(): net.act("BAN_PLAYER", {"target": p.id}))
			continue
		if int(p.pending) == 1:
			button(line, "Approva check-in", func(): net.act("APPROVE_CHECKIN", {"target": p.id}))
		if int(p.inside_base) == 1 and int(p.alive) == 1:
			button(line, "Passa ruolo", func(): net.act("HANDOFF", {"target": p.id}))
		if flow.get("ballot") != null:
			button(line, "Vota impostore", func(): net.act("BALLOT", {"target": p.id}))
	var actions := row(dynamic)
	if lobby:
		if game.get("host_change_target"):
			var choice := OptionButton.new()
			for p in phones():
				choice.add_item(p.name)
				choice.set_item_metadata(choice.item_count - 1, p.id)
				if p.id == game.host_change_target:
					choice.select(choice.item_count - 1)
			actions.add_child(choice)
			button(actions, "Conferma Centralinista e inizia", func(): net.act("PICK_CENTRALINISTA", {"target": choice.get_selected_metadata()}))
		else:
			button(actions, "Avvia round", func(): net.act("START_ROUND", {}))
			button(actions, "Avvio di prova (1-2 telefoni)", func(): net.act("FORCE_START", {"safe": true}))
		return
	button(actions, "Avanza atto", func(): net.act("ADVANCE", {}))
	button(actions, "Prosegui", func(): net.act("NEXT_STAGE", {}))
	button(actions, "Briefing in sede", func(): net.act("BRIEFING", {"mode": "base"}))
	button(actions, "Briefing a distanza", func(): net.act("BRIEFING", {"mode": "remote"}))
	button(actions, "Voto impostore", func(): net.act("START_BALLOT", {}))
	button(actions, "Compra PATCH-LINK", func(): net.act("BUY", {"item": "PATCH-LINK"}))
	var vote := row(dynamic)
	var entity := OptionButton.new()
	for id in game.entity_catalog:
		entity.add_item(id)
	vote.add_child(entity)
	button(vote, "Vota entità", func(): net.act("VOTE", {"entity": entity.get_item_text(entity.selected)}))

func _exit_tree():
	if pid > 0:
		OS.kill(pid)
