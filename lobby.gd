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
var room := preload("res://lobby.tscn").instantiate()
var map := preload("res://map.gd").new()
var side := VBoxContainer.new()
var public_url := ""
var funnel_pid := -1
var funnel_run := {}
var funnel_state := Label.new()
var pages := {}
var tabs := {}
var summary := Label.new()
var gps_log := Label.new()
var place_tools: Array[Control] = []
var panel := PanelContainer.new()
var info := Label.new()
var problem := Label.new()
var address := LineEdit.new()
var link := LineEdit.new()
var coords := LineEdit.new()
var settings := VBoxContainer.new()
var dynamic := VBoxContainer.new()
var spins := {}

func _ready():
	add_supervisor()
	layer = 4
	add_child(room)
	panel.theme = make_theme()
	panel.anchor_left = 0.08
	panel.anchor_right = 0.92
	panel.anchor_top = 0.06
	panel.anchor_bottom = 0.94
	room.used.connect(open_station)
	add_child(panel)
	var columns := row(panel)
	side.custom_minimum_size.x = 170
	columns.add_child(side)
	var logo := TextureRect.new()
	logo.texture = load("res://assets/ui/logo.png")
	logo.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	logo.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	logo.custom_minimum_size = Vector2(160, 80)
	side.add_child(logo)
	var scroll := ScrollContainer.new()
	scroll.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	columns.add_child(scroll)
	var box := VBoxContainer.new()
	box.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	scroll.add_child(box)
	for title in ["Panoramica", "Impostazioni", "Posizione"]:
		var page := VBoxContainer.new()
		box.add_child(page)
		pages[title] = page
		tabs[title] = button(side, title, open_page.bind(title))
		tabs[title].toggle_mode = true
		heading(page, title, 44)
	button(side, "Chiudi [F2]", toggle)
	button(box, "Chiudi [Esc]", toggle)

	var home: VBoxContainer = pages.Panoramica
	info.text = "Crea una partita per cominciare."
	info.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	home.add_child(info)
	add_problem(home)
	button(home, "Crea partita", create)
	home.add_child(settings)
	heading(settings, "Invito per i telefoni", 30)
	address.placeholder_text = "Indirizzo per i telefoni (https del tunnel)"
	if FileAccess.file_exists(PUBLIC):
		address.text = FileAccess.get_file_as_string(PUBLIC)
	address.text_changed.connect(func(text: String):
		FileAccess.open(PUBLIC, FileAccess.WRITE).store_string(text)
		show_link())
	settings.add_child(address)
	link.editable = false
	settings.add_child(link)
	add_funnel_state()
	button(settings, "Copia link", func(): DisplayServer.clipboard_set(link.text))
	settings.add_child(summary)
	settings.hide()
	home.add_child(dynamic)

	var options: VBoxContainer = pages.Impostazioni
	note(options, "Si salvano da sole quando cambi un valore.")
	heading(options, "Area, oggetti e monete", 30)
	grid(options, "LOBBY_SETTINGS", [["radius", "Raggio area (m)", 20, 5000, 100], ["props", "Numero prop", 0, 50, 6],
		["roundMinutes", "Durata round (min)", 1, 360, 30], ["propRespawnSeconds", "Ricarica prop (sec)", 0, 86400, 120],
		["coinPerMinute", "Monete al minuto", 0, 10000, 1], ["coinPerProp", "Monete per prop", 0, 10000, 2], ["coinPerClue", "Monete per indizio", 0, 10000, 1]])
	heading(options, "Tempi", 30)
	grid(options, "FLOW_SETTINGS", [["act", "Ricerca prop (min)", 1, 120, 10], ["base", "Briefing in sede (min)", 1, 60, 5],
		["remote", "Briefing a distanza (min)", 1, 60, 3], ["events", "Eventi del mostro", 0, 10, 3], ["decide", "Decisione (sec)", 10, 600, 60]])

	var place: VBoxContainer = pages.Posizione
	map.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	place.add_child(map)
	var tools := row(place)
	button(tools, "+", func(): map.set_zoom(map.zoom + 1))
	button(tools, "-", func(): map.set_zoom(map.zoom - 1))
	button(tools, "Centra sulla base", map.recenter)
	button(tools, "Sposta la base sulla mappa", func():
		map.placing = true
		gps_log.text = "Clicca sulla mappa il punto della base.")
	map.picked.connect(func(lat: float, lon: float):
		gps_log.text = "Base: %.6f, %.6f" % [lat, lon]
		net.act("SET_ORIGIN", {"lat": lat, "lon": lon, "source": "manual"}))
	button(place, "Chiedi la posizione ai telefoni", ask_positions)
	place.add_child(gps_log)
	place.move_child(gps_log, 1)
	coords.placeholder_text = "oppure incolla: 43.1107, 12.3908"
	place.add_child(coords)
	button(place, "Imposta da coordinate", func():
		var parts := coords.text.split(",")
		if parts.size() == 2:
			net.act("SET_ORIGIN", {"lat": float(parts[0]), "lon": float(parts[1]), "source": "manual"}))
	net.gps_reply.connect(func(data: Dictionary):
		gps_log.text += "%s: %s\n" % [data.name, "precisione %d m" % int(data.accuracy) if data.ok else str(data.error)])
	# in partita la mappa serve solo a guardare: i comandi per la base spariscono
	for node in place.get_children():
		if node != map and node != tools and node != pages.Posizione.get_child(0):
			place_tools.append(node)
	place_tools.append(tools.get_child(3))
	var gallery := GridContainer.new()
	gallery.columns = 4
	pages["Mostri"] = VBoxContainer.new()
	tabs["Mostri"] = button(side, "Mostri", open_page.bind("Mostri"))
	tabs["Mostri"].toggle_mode = true
	box.add_child(pages.Mostri)
	heading(pages.Mostri, "Mostri", 44)
	pages.Mostri.add_child(gallery)
	for file in ["thisman.png", "ciochins.jpg", "pacciani.jpg", "gnomo.jpg"]:
		var picture := TextureRect.new()
		picture.texture = load("res://assets/taccuino/" + file)
		picture.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
		picture.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
		picture.custom_minimum_size = Vector2(180, 240)
		gallery.add_child(picture)
	open_page("Panoramica")
	panel.hide()
	update_room.call_deferred()

func add_funnel_state():
	funnel_state.add_theme_color_override("font_color", Color("27e0d6"))
	settings.add_child(funnel_state)

func ask_positions():
	var count := phones().size() if state else 0
	if count == 0:
		gps_log.text = "Nessun telefono collegato a questa lobby: falli entrare dal link d'invito attuale."
		return
	gps_log.text = "Richiesta inviata a %d telefoni, attendo risposta...\n" % count
	net.send({"type": "gps_request"})

func add_problem(parent: Node):
	problem.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	problem.add_theme_color_override("font_color", Color("ff5468"))
	parent.add_child(problem)

func show_problem(text: String):
	problem.text = text
	await get_tree().create_timer(8.0).timeout
	if problem.text == text:
		problem.text = ""

func add_supervisor():
	add_child(preload("res://supervisor.gd").new())

func in_room() -> bool:
	return state.is_empty() or state.game.phase == "LOBBY"

func busy() -> bool:
	return panel.visible or room.active

func update_room():
	var inside := in_room()
	if inside != room.active:
		room.enter(inside)
	room.busy = panel.visible
	side.visible = not inside
	toggled.emit()

func toggle_map():
	if panel.visible and pages.Posizione.visible:
		panel.hide()
		update_room()
	else:
		open_station("Posizione")

func open_station(title: String):
	open_page(title)
	panel.show()
	update_room()

func make_theme() -> Theme:
	var theme := Theme.new()
	var styles := [["PanelContainer", "panel", "08070a", 0.93], ["Button", "normal", "1a1014", 1.0], ["Button", "hover", "3a0c14", 1.0],
		["Button", "pressed", "5a1220", 1.0], ["LineEdit", "normal", "120d10", 1.0], ["LineEdit", "read_only", "120d10", 1.0]]
	for item in styles:
		var style := StyleBoxFlat.new()
		style.bg_color = Color(item[2], item[3])
		style.border_color = Color("27e0d6") if item[1] == "hover" else Color("4a2a33")
		style.set_border_width_all(1)
		style.set_corner_radius_all(2)
		style.set_content_margin_all(8)
		theme.set_stylebox(item[1], item[0], style)
	theme.set_color("font_color", "Label", Color("f3ecec"))
	return theme

func heading(parent: Node, text: String, size: int):
	var label := Label.new()
	label.text = text
	label.add_theme_font_override("font", load("res://assets/ui/vt323.ttf"))
	label.add_theme_font_size_override("font_size", size)
	label.add_theme_color_override("font_shadow_color", Color("ff2b4e", 0.6))
	parent.add_child(label)

func note(parent: Node, text: String):
	var label := Label.new()
	label.text = text
	label.modulate.a = 0.6
	parent.add_child(label)

func grid(parent: Node, action: String, items: Array):
	var table := GridContainer.new()
	table.columns = 2
	parent.add_child(table)
	for item in items:
		var label := Label.new()
		label.text = item[1]
		table.add_child(label)
		var spin := SpinBox.new()
		spin.min_value = item[2]
		spin.max_value = item[3]
		spin.value = item[4]
		table.add_child(spin)
		spins[item[0]] = spin
		spin.value_changed.connect(func(_value):
			var data := {}
			for other in items:
				data[other[0]] = int(spins[other[0]].value)
			net.act(action, data))

func open_page(title: String):
	for key in pages:
		pages[key].visible = key == title
		tabs[key].button_pressed = key == title

# Allinea i campi ai valori salvati sul server.
func sync_settings():
	var game: Dictionary = state.game
	var saved := {"radius": "radius_m", "props": "prop_count", "roundMinutes": "round_minutes", "propRespawnSeconds": "prop_respawn_seconds",
		"coinPerMinute": "coin_per_minute", "coinPerProp": "coin_per_prop", "coinPerClue": "coin_per_clue"}
	var values: Dictionary = state.get("flow_settings", {}).duplicate()
	for key in saved:
		values[key] = game.get(saved[key])
	for key in spins:
		if values.get(key) != null and not spins[key].get_line_edit().has_focus():
			spins[key].set_value_no_signal(values[key])
	summary.text = "Area %d m - %d prop - round %d min" % [int(spins.radius.value), int(spins.props.value), int(spins.roundMinutes.value)]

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
	if panel.visible and in_room():
		open_page("Panoramica")
	update_room()

# Avvia il server se non sta già girando su questo PC.
func ensure_server() -> bool:
	net.base = "http://127.0.0.1:%d" % PORT
	if (await net.fetch("/session"))[0] != 0:
		return true
	if pid <= 0 or not OS.is_process_running(pid):
		var problem := check_server()
		if problem != "":
			return fail(problem)
		find_public_url()
		if public_url != "":
			# serve al server per il link e per comparire nella lista dell'app Android
			OS.set_environment("PUBLIC_BASE_URL", public_url)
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

# Indirizzo https di questo PC su Tailscale, vuoto se Tailscale non c'è.
func find_public_url():
	var output: Array = []
	if OS.execute("tailscale", ["status", "--json"], output) != 0:
		return
	var data = JSON.parse_string(output[0])
	if data is Dictionary and data.get("Self"):
		var host := str(data.Self.get("DNSName", "")).trim_suffix(".")
		if host != "":
			public_url = "https://" + host

# Accende il funnel (se non lo è già) e mette l'indirizzo nel link d'invito.
func start_funnel():
	problem.text = ""
	if public_url == "":
		find_public_url()
	if public_url == "":
		problem.text = "Tailscale non trovato o non collegato: avvialo, oppure scrivi l'indirizzo a mano."
		return
	address.text = public_url
	FileAccess.open(PUBLIC, FileAccess.WRITE).store_string(public_url)
	show_link()
	if not funnel_on():
		open_funnel()
	for attempt in 8:
		if funnel_on():
			problem.text = ""
			funnel_state.text = "Funnel attivo: " + public_url
			return
		await get_tree().create_timer(2.0).timeout
	funnel_state.text = ""
	problem.text = "Funnel non attivo, i telefoni non possono collegarsi.\n" + funnel_output()

func funnel_on() -> bool:
	var output: Array = []
	OS.execute("tailscale", ["funnel", "status", "--json"], output)
	var data = JSON.parse_string("".join(output))
	if not data is Dictionary:
		return false
	for config in [data] + data.get("Foreground", {}).values():
		var web: Dictionary = config.get("Web", {})
		for host in config.get("AllowFunnel", {}):
			if config["AllowFunnel"][host] and JSON.stringify(web.get(host, {})).contains(":%d\"" % PORT):
				return true
	return false

func open_funnel():
	if funnel_pid > 0 and OS.is_process_running(funnel_pid):
		return
	funnel_run = OS.execute_with_pipe("tailscale", ["funnel", str(PORT)], false)
	funnel_pid = funnel_run.get("pid", -1)

func funnel_output() -> String:
	var text := ""
	for pipe in ["stdio", "stderr"]:
		if funnel_run.has(pipe):
			text += funnel_run[pipe].get_buffer(4000).get_string_from_utf8()
	if text.strip_edges() == "":
		return "Lancia «tailscale funnel %d» in un terminale e guarda cosa dice." % PORT
	return text.strip_edges().right(600)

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
	start_funnel()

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
	elif was == "LOBBY" and not lobby:
		panel.hide()
	settings.visible = lobby
	tabs.Impostazioni.visible = lobby
	tabs.Posizione.text = "Posizione" if lobby else "Mappa [G]"
	for node in place_tools:
		node.visible = lobby
	map.update_state(game, state.players.filter(func(p): return p.id != state.me.id), net.online)
	if lobby:
		sync_settings()
	else:
		map.placing = false
		if was == "LOBBY" or pages.Impostazioni.visible:
			open_page("Panoramica")
	if was != game.phase or game.id != old_id:
		update_room()
	var flow: Dictionary = state.flow if state.get("flow") else {}
	info.text = "Lobby: %d telefoni online - base GPS %s" % [phones().size(), "pronta" if game.origin_set else "mancante"] if lobby else \
		"%s - %s - %s crediti" % [game.phase, flow.get("stage", ""), str(int(game.get("wallet", 0)))]
	var next := JSON.stringify([game.phase, game.get("host_change_target"), flow.get("stage"), flow.get("ballot") != null,
		state.players.map(func(p): return [p.id, p.name, p.alive, p.pending, p.inside_base, p.id in net.online])])
	if next != signature:
		signature = next
		room.set_people(state.players.filter(func(p): return p.id != state.me.id).map(func(p): return {"name": p.name, "online": p.id in net.online}))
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
	for process in [pid, funnel_pid]:
		if process > 0:
			OS.kill(process)
