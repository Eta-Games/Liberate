extends "res://station.gd"
# PATCH-LINK: si infilano i due cavi nelle prese dei giocatori da collegare.

const CABLES := [Color("ff5468"), Color("56d6c9")]

var device: Node3D
var board := Control.new()
var info: Label
var players: Array = []      # [{id, name}]
var plugs: Array = ["", ""]  # id del giocatore in cui è infilato ogni cavo
var dragging := -1
var mouse := Vector2.ZERO
var pending := 0.0           # in attesa della risposta del server
var was_live := false
var note := ""

func _init():
	heading = "PATCH-LINK"
	accent = Color("56d6c9")
	width = 420.0

func build():
	info = text(card(), "")
	board.custom_minimum_size = Vector2(380, 280)
	board.clip_contents = true
	board.draw.connect(draw_board)
	board.gui_input.connect(on_input)
	box.add_child(board)

func active() -> Variant:
	return net.patch.call if net != null and net.patch != null else null

# il centralino esiste solo se l'hai comprato (o se sta ancora collegando)
func owned() -> bool:
	return net != null and net.patch != null and (int(net.patch.links) > 0 or net.patch.call != null)

func jack_at(index: int) -> Vector2:
	return Vector2(65 + (index % 3) * 125, 40 + int(index / 3) * 90)

func rest_at(cable: int) -> Vector2:
	return Vector2(125 + cable * 130, board.size.y - 34)

func base_at(cable: int) -> Vector2:
	return Vector2(125 + cable * 130, board.size.y + 40)

func index_of(id: String) -> int:
	for i in players.size():
		if players[i].id == id:
			return i
	return -1

func tip_at(cable: int) -> Vector2:
	if dragging == cable:
		return mouse
	var i := index_of(plugs[cable])
	return jack_at(i) if i >= 0 else rest_at(cable)

func update(state: Dictionary):
	var me: String = state.me.id
	players = state.players.filter(func(p): return int(p.alive) == 1 and p.id != me and p.id in net.online) \
		.map(func(p): return {"id": p.id, "name": str(p.name)})
	board.custom_minimum_size.y = maxf(280, int((players.size() + 2) / 3) * 90 + 130)
	var call = active()
	if call != null:
		pending = 0
		note = ""
		# riaperto il gioco: rimette i cavi al loro posto
		for i in 2:
			if index_of(plugs[i]) < 0:
				for p in players:
					if p.name == call.names[i]:
						plugs[i] = p.id
	elif was_live:
		plugs = ["", ""]
	was_live = call != null
	for i in 2:
		if pending <= 0 and call == null and index_of(plugs[i]) < 0:
			plugs[i] = ""
	if device != null:
		device.visible = owned()
		device.get_node("Spia").visible = call != null
	refresh()

func refresh():
	if info == null:
		return
	var call = active()
	var links := int(net.patch.links) if net != null and net.patch != null else 0
	var line := "Trascina un cavo su un giocatore, oppure clicca la presa."
	if call != null:
		line = "%s  -  %s\n%s\nStacca un cavo per chiudere." % [call.names[0], call.names[1], "IN LINEA" if call.get("live", false) else "Squilla..."]
	elif pending > 0:
		line = "Collegamento in corso..."
	elif players.size() < 2:
		line = "Servono due giocatori online."
	elif net.patch != null and net.patch.busy:
		line = "La linea è occupata."
	info.text = "PATCH-LINK disponibili: %d\n%s%s" % [links, line, "\n" + note if note != "" else ""]
	board.queue_redraw()

func show_note(value: String):
	pending = 0
	plugs = ["", ""] if active() == null else plugs
	note = value
	refresh()

func plug(cable: int, id: String):
	if pending > 0 or active() != null or plugs[1 - cable] == id:
		return
	note = ""
	plugs[cable] = id
	if plugs[0] != "" and plugs[1] != "" and not net.patch.busy:
		pending = 4.0
		net.send({"type": "remote", "cmd": "patch", "a": plugs[0], "b": plugs[1]})
	refresh()

# staccare un cavo chiude il collegamento
func unplug(cable: int):
	if pending > 0:
		return
	var call = active()
	if call != null:
		net.send({"type": "remote", "cmd": "unpatch", "target": call.id})
	plugs[cable] = ""
	refresh()

func on_input(event):
	if event is InputEventMouseMotion:
		mouse = event.position
		board.queue_redraw()
	elif event is InputEventMouseButton and event.button_index == MOUSE_BUTTON_LEFT:
		mouse = event.position
		if event.pressed:
			press(event.position)
		elif dragging >= 0:
			release(event.position)

func press(at: Vector2):
	# prima si prende la spina sotto il puntatore
	for i in 2:
		if at.distance_to(tip_at(i)) < 24:
			if plugs[i] != "":
				unplug(i)
				if plugs[i] != "":
					return
			dragging = i
			return
	# clic su una presa libera: ci va il primo cavo libero
	for j in players.size():
		if at.distance_to(jack_at(j)) < 28:
			var free := plugs.find("")
			if free >= 0:
				plug(free, players[j].id)

func release(at: Vector2):
	var cable := dragging
	dragging = -1
	for j in players.size():
		if at.distance_to(jack_at(j)) < 32:
			plug(cable, players[j].id)
	board.queue_redraw()

func _process(delta):
	if pending > 0:
		pending -= delta
		if pending <= 0 and active() == null:
			show_note("Nessuna risposta: riprova.")

func close():
	dragging = -1
	super()

func draw_board():
	var font := board.get_theme_default_font()
	board.draw_rect(Rect2(Vector2.ZERO, board.size), Color(0, 0, 0, 0.45))
	for j in players.size():
		var at := jack_at(j)
		var used: bool = players[j].id in plugs
		board.draw_circle(at, 22, Color("6d5a3a"))
		board.draw_circle(at, 17, Color("c9a55c") if used else Color("8c7443"))
		board.draw_circle(at, 9, Color(0.02, 0.02, 0.02))
	for i in 2:
		var from := base_at(i)
		var to := tip_at(i)
		var sag := Vector2(0, 90)
		var points := PackedVector2Array()
		for k in 25:
			points.append(from.bezier_interpolate(from + sag, to + sag, to, k / 24.0))
		board.draw_polyline(points, Color(0, 0, 0, 0.7), 11, true)
		board.draw_polyline(points, CABLES[i], 7, true)
		board.draw_circle(to, 14, CABLES[i].darkened(0.35))
		board.draw_circle(to, 8, CABLES[i])
	# i nomi sopra i cavi, così si leggono sempre
	for j in players.size():
		var label := jack_at(j) + Vector2(-55, 30)
		board.draw_rect(Rect2(label, Vector2(110, 20)), Color(0, 0, 0, 0.8))
		board.draw_string(font, label + Vector2(0, 16), players[j].name, HORIZONTAL_ALIGNMENT_CENTER, 110, 20, UI.INK)
