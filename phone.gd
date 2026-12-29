extends CanvasLayer

signal toggled

var net: Node
var call = null
var group := ""
var expanded := false
var panel := PanelContainer.new()
var title := Label.new()
var status := Label.new()
var wave := Control.new()
var actions := HBoxContainer.new()
var contacts := VBoxContainer.new()
var patch_box := VBoxContainer.new()
var first := OptionButton.new()
var second := OptionButton.new()
var patch_info := Label.new()
var accept: Button
var hang: Button
var mute: Button
var join: Button
var group_mute: Button
var connect_patch: Button
var end_patch: Button
var ring := AudioStreamPlayer.new()
var ring_wait := 0.0
var roster := ""

func _ready():
	layer = 5 # sopra il menu e la mappa: la chiamata si vede sempre
	var style := StyleBoxFlat.new()
	style.bg_color = Color(0.02, 0.07, 0.04, 0.93)
	style.border_color = Color(0.55, 0.9, 0.65, 0.8)
	style.set_border_width_all(2)
	style.set_content_margin_all(12)
	panel.add_theme_stylebox_override("panel", style)
	panel.position = Vector2(24, 70)
	panel.custom_minimum_size.x = 340
	add_child(panel)
	var box := VBoxContainer.new()
	panel.add_child(box)
	box.add_child(title)
	box.add_child(status)
	wave.custom_minimum_size = Vector2(316, 40)
	wave.draw.connect(draw_wave)
	box.add_child(wave)
	box.add_child(actions)
	accept = button(actions, "[Y] Accetta", command.bind("accept"))
	mute = button(actions, "", command.bind("mute"))
	hang = button(actions, "", command.bind("hang"))
	join = button(box, "Entra nella chiamata di gruppo", command.bind("group"))
	group_mute = button(box, "", command.bind("groupMute"))
	box.add_child(contacts)
	box.add_child(patch_box)
	patch_box.add_child(patch_info)
	patch_box.add_child(first)
	patch_box.add_child(second)
	connect_patch = button(patch_box, "Collega i due", start_patch)
	end_patch = button(patch_box, "Chiudi collegamento", stop_patch)
	ring.stream = load("res://assets/sfx/click.wav")
	add_child(ring)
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

func toggle():
	expanded = not expanded
	refresh()
	toggled.emit()

func set_call(value, group_state: String):
	var was_incoming: bool = call != null and call.incoming
	call = value
	group = group_state
	if call != null and call.incoming and not was_incoming:
		ring_wait = 0.0
	refresh()

func update_roster(state: Dictionary):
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
	panel.visible = expanded or call != null or group != ""
	title.text = call.title if call != null else "TELEFONO   [V]"
	status.text = call.state if call != null else "Nessuna chiamata"
	wave.visible = call != null
	actions.visible = call != null
	if call != null:
		accept.visible = call.incoming
		mute.visible = not call.incoming
		mute.text = "[M] Riattiva audio" if call.muted else "[M] Muta audio"
		hang.text = "[N] Rifiuta" if call.incoming else "[N] Chiudi"
	join.visible = group == "join"
	group_mute.visible = group != "" and group != "join"
	group_mute.text = group
	contacts.visible = expanded
	var info = net.patch if net else null
	patch_box.visible = expanded and info != null and (int(info.links) > 0 or info.call != null)
	if patch_box.visible:
		var active = info.call
		patch_info.text = "PATCH-LINK: %d" % int(info.links) if active == null else " - ".join(active.names)
		first.visible = active == null
		second.visible = active == null
		connect_patch.visible = active == null
		connect_patch.disabled = info.busy or first.item_count < 2
		end_patch.visible = active != null
	panel.reset_size.call_deferred()

func _process(delta):
	if call == null:
		return
	wave.queue_redraw()
	ring_wait -= delta
	if call.incoming and ring_wait <= 0:
		ring_wait = 1.2
		ring.play()

func draw_wave():
	var lost: bool = "perso" in call.state.to_lower() or "riconnessione" in call.state.to_lower()
	var strength := 17.0 if call.state == "Voce connessa" else 5.0
	var points := PackedVector2Array()
	for x in range(0, 317, 4):
		var y := randf_range(-17, 17) if lost else sin(x / 9.0 + Time.get_ticks_msec() / 90.0) * randf() * strength
		points.append(Vector2(x, 20 + y))
	wave.draw_polyline(points, Color("ff5468") if lost else Color("78e3b2"), 1.5)
