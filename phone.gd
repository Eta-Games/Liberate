extends CanvasLayer

const MENU_WIDTH := 340.0

var net: Node
var device: Node3D   # il telefono fisico (telefono.tscn)
var call = null
var group := ""
var panel := PanelContainer.new()
var title := Label.new()
var status := Label.new()
var view := preload("res://call_view.gd").new()
var note := ""
var note_wait := 0.0
var whisper := AudioStreamPlayer.new()
var actions := HBoxContainer.new()
var contacts := VBoxContainer.new()
var patch_box := VBoxContainer.new()
var first := OptionButton.new()
var second := OptionButton.new()
var patch_info := Label.new()
var buy_patch: Button
var accept: Button
var hang: Button
var mute: Button
var join: Button
var group_mute: Button
var connect_patch: Button
var end_patch: Button
var ring_wait := 0.0
var roster := ""
var briefing_box := VBoxContainer.new()
var briefing_info := Label.new()
var recall: Button
var register := VBoxContainer.new()
var requests := {}   # id -> ora dell'ultima richiesta di ingresso
var waiting := {}    # id -> la richiesta è ancora da approvare
var stage := ""
var register_key := ""

func _ready():
	layer = 2
	# niente schermo pieno: il telefono resta in vista a sinistra, il menu a destra
	var root := Control.new()
	root.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	root.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(root)
	var style := StyleBoxFlat.new()
	style.bg_color = Color(0.02, 0.07, 0.04, 0.93)
	style.border_color = Color(0.55, 0.9, 0.65, 0.8)
	style.border_width_left = 3
	style.set_content_margin_all(12)
	style.content_margin_top = 56
	panel.add_theme_stylebox_override("panel", style)
	root.add_child(panel)
	var scroll := ScrollContainer.new()
	scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	panel.add_child(scroll)
	var box := VBoxContainer.new()
	box.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	var help := Label.new()
	help.text = "[E] o [Esc] riaggancia"
	box.add_child(help)
	scroll.add_child(box)
	box.add_child(title)
	box.add_child(status)
	box.add_child(view)
	box.add_child(actions)
	accept = button(actions, "[Y] Accetta", command.bind("accept"))
	mute = button(actions, "", command.bind("mute"))
	hang = button(actions, "", command.bind("hang"))
	join = button(box, "Entra nella chiamata di gruppo", command.bind("group"))
	group_mute = button(box, "", command.bind("groupMute"))
	box.add_child(briefing_box)
	briefing_info.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	briefing_box.add_child(briefing_info)
	recall = button(briefing_box, "Richiama tutti in sede", func(): net.act("BRIEFING", {"mode": "base"}))
	briefing_box.add_child(register)
	briefing_box.hide()
	box.add_child(patch_box)
	box.add_child(contacts)
	patch_info.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	patch_box.add_child(patch_info)
	buy_patch = button(patch_box, "Compra PATCH-LINK (3 crediti)", func(): net.act("BUY", {"item": "PATCH-LINK"}))
	patch_box.add_child(first)
	patch_box.add_child(second)
	connect_patch = button(patch_box, "Collega i due", start_patch)
	end_patch = button(patch_box, "Chiudi collegamento", stop_patch)
	add_child(whisper)
	hide()
	refresh()

func button(parent: Node, text: String, action: Callable) -> Button:
	var b := Button.new()
	b.text = text
	b.focus_mode = Control.FOCUS_NONE
	b.pressed.connect(action)
	parent.add_child(b)
	return b

func command(cmd: String):
	net.send({"type": "remote", "cmd": cmd})

func start_call(id: String):
	net.send({"type": "remote", "cmd": "call", "target": id})

func start_patch():
	if first.selected >= 0 and second.selected >= 0:
		net.send({"type": "remote", "cmd": "patch", "a": first.get_selected_metadata(), "b": second.get_selected_metadata()})

func stop_patch():
	net.send({"type": "remote", "cmd": "unpatch", "target": net.patch.call.id})

func open():
	show()
	refresh()
	panel.set_anchors_and_offsets_preset(Control.PRESET_RIGHT_WIDE)
	panel.offset_left = 0
	panel.offset_right = MENU_WIDTH
	var slide := create_tween().set_parallel().set_trans(Tween.TRANS_CUBIC)
	slide.tween_property(panel, "offset_left", -MENU_WIDTH, 0.25)
	slide.tween_property(panel, "offset_right", 0.0, 0.25)

# allontanarsi vuol dire riagganciare; una chiamata in arrivo continua a squillare
func close():
	hide()
	if call != null and not call.incoming:
		command("hang")

func ringing() -> bool:
	return call != null and call.incoming

func set_call(value, group_state: String):
	var was_incoming := ringing()
	call = value
	if call != null:
		note = ""
		note_wait = 0.0
		# senza nessuno alla cornetta una chiamata non può restare aperta
		if not call.incoming and not visible:
			command.call_deferred("hang")
	group = group_state
	if ringing() and not was_incoming:
		ring_wait = 0.0
	refresh()

# briefing in sede: richiamo e registro di chi ha chiesto di entrare
func update_briefing(state: Dictionary):
	var flow = state.get("flow")
	briefing_box.visible = net.patch != null and flow != null
	if flow == null:
		stage = ""
		requests.clear()
		waiting.clear()
		return
	# a ogni nuova ricerca il registro riparte da zero
	if flow.stage == "SEARCH" and stage != "SEARCH":
		requests.clear()
		waiting.clear()
	stage = flow.stage
	var players: Array = state.players.filter(func(p): return int(p.alive) == 1 and p.id != state.me.id)
	for p in players:
		var pending: bool = int(p.get("pending", 0)) == 1
		if pending and not waiting.get(p.id, false):
			requests[p.id] = Time.get_time_string_from_system().substr(0, 5)
		waiting[p.id] = pending
	var here: bool = stage == "BRIEFING" and flow.get("mode") == "base"
	recall.disabled = stage != "CHOOSE"
	var hint := "Puoi richiamare a ricerca finita."
	if stage == "CHOOSE":
		hint = "La ricerca è finita: richiama la squadra."
	elif here:
		hint = "Briefing in sede in corso."
	briefing_info.text = "BRIEFING IN SEDE\n%s\nRichieste di ingresso: %d" % [hint, requests.size()]
	var key := JSON.stringify([players.map(func(p): return [p.id, p.name, p.get("pending", 0), p.get("inside_base", 0)]), requests])
	if key == register_key:
		return
	register_key = key
	for child in register.get_children():
		child.queue_free()
	for p in players:
		var line := HBoxContainer.new()
		register.add_child(line)
		var label := Label.new()
		label.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		label.clip_text = true
		var inside: bool = int(p.get("inside_base", 0)) == 1
		var where := "dentro" if inside else "fuori"
		if waiting.get(p.id, false):
			where = "chiede di entrare"
		label.text = "%s: %s" % [p.name, where]
		if requests.has(p.id):
			label.text += " (%s)" % requests[p.id]
		line.add_child(label)
		if waiting.get(p.id, false):
			button(line, "Fai entrare", func(): net.act("APPROVE_CHECKIN", {"target": p.id}))

func update_roster(state: Dictionary):
	update_briefing(state)
	var players: Array = state.players.filter(func(p): return int(p.alive) == 1 and p.id != state.me.id)
	var value := JSON.stringify([players.map(func(p): return [p.id, p.name, p.id in net.online]), call != null])
	if value != roster:
		roster = value
		for child in contacts.get_children():
			child.queue_free()
		first.clear()
		second.clear()
		for p in players:
			var b := button(contacts, "Chiama " + str(p.name), start_call.bind(p.id))
			b.disabled = call != null or not p.id in net.online
			if p.id in net.online:
				for list in [first, second]:
					list.add_item(str(p.name))
					list.set_item_metadata(list.item_count - 1, p.id)
		if second.item_count > 1:
			second.select(1)
	refresh()

func refresh():
	var line: bool = net != null and net.active
	title.text = call.title if call != null else "TELEFONO"
	status.text = call.state if call != null else (note if note != "" else ("Nessuna chiamata" if line else "Nessuna linea: [F2] crea una partita"))
	view.state = status.text
	view.visible = call != null
	actions.visible = call != null
	if call != null:
		accept.visible = call.incoming
		mute.visible = not call.incoming
		mute.text = "[M] Riattiva audio" if call.muted else "[M] Muta audio"
		hang.text = "[N] Rifiuta" if call.incoming else "[N] Chiudi"
	join.visible = group == "join"
	group_mute.visible = group != "" and group != "join"
	group_mute.text = group
	contacts.visible = line
	var info = net.patch if net else null
	# la sezione c'è sempre per il Centralinista, anche senza PATCH-LINK
	patch_box.visible = info != null
	if patch_box.visible:
		var active = info.call
		var links := int(info.links)
		if active != null:
			patch_info.text = "IN LINEA: " + " - ".join(active.names)
		else:
			patch_info.text = "METTI IN CONTATTO 2 GIOCATORI   (PATCH-LINK: %d)" % links
			if links == 0:
				patch_info.text += "\nServe un PATCH-LINK."
			elif first.item_count < 2:
				patch_info.text += "\nServono due giocatori online."
		buy_patch.visible = active == null and links == 0
		first.visible = active == null
		second.visible = active == null
		connect_patch.visible = active == null
		connect_patch.disabled = info.busy or links == 0 or first.item_count < 2 or call != null
		end_patch.visible = active != null

func on_event(data: Dictionary):
	if data.type == "call_end":
		whisper.stop()
		show_note(str(data.get("reason", "Terminata")))
		return
	var path := "res://server/public" + str(data.get("sound", "/go-to-sleep.wav"))
	whisper.stream = AudioStreamWAV.load_from_file(ProjectSettings.globalize_path(path))
	whisper.play()

func show_note(text: String):
	note = text
	note_wait = 4.0
	refresh()

func _process(delta):
	if note_wait > 0:
		note_wait -= delta
		if note_wait <= 0:
			note = ""
			refresh()
	if device == null:
		return
	# cornetta alzata durante la chiamata, spia e campanello quando squilla
	var up: bool = call != null and not call.incoming
	device.get_node("Cornetta").position = Vector3(-0.22, -0.04, 0.12) if up else Vector3(0, 0.13, 0.11)
	device.get_node("Cornetta").rotation.z = 1.2 if up else 0.0
	var bell: AudioStreamPlayer3D = device.get_node("Squillo")
	var lit := false
	if ringing():
		ring_wait -= delta
		if ring_wait <= 0:
			ring_wait = 2.5
			bell.play()
		lit = int(Time.get_ticks_msec() / 150) % 2 == 0
	elif bell.playing:
		bell.stop()
	device.get_node("Spia").visible = lit
