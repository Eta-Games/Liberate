extends "res://station.gd"
# Postazione briefing: richiamo in sede con il registro degli ingressi e videochiamata (ancora da collegare).

var briefing_box: VBoxContainer
var briefing_info: Label
var recall: Button
var register := VBoxContainer.new()
var requests := {}   # id -> ora dell'ultima richiesta di ingresso
var waiting := {}    # id -> la richiesta è ancora da approvare
var stage := ""
var register_key := ""
var tiles := GridContainer.new()
var tiles_key := ""

func _init():
	heading = "BRIEFING"
	accent = Color("8fb4ff")

func build():
	briefing_box = card("IN SEDE")
	briefing_info = text(briefing_box, "")
	recall = button(briefing_box, "Richiama tutti in sede", func(): net.act("BRIEFING", {"mode": "base"}))
	briefing_box.add_child(register)
	briefing_box.get_parent().hide()
	var video := card("VIDEOCHIAMATA")
	tiles.columns = 2
	video.add_child(tiles)
	button(video, "Avvia videochiamata").disabled = true
	text(video, "Video in arrivo.").add_theme_color_override("font_color", UI.DIM)

# un riquadro vuoto per ogni giocatore vivo: qui andrà il suo video
func update_call(state: Dictionary):
	var players: Array = state.players.filter(func(p): return int(p.alive) == 1 and p.id != state.me.id)
	var key := JSON.stringify(players.map(func(p): return p.name))
	if key == tiles_key:
		return
	tiles_key = key
	for child in tiles.get_children():
		child.queue_free()
	for p in players:
		var tile := button(tiles, "%s\nnessun video" % p.name)
		tile.disabled = true
		tile.clip_text = true
		tile.custom_minimum_size = Vector2(160, 90)

# briefing in sede: richiamo e registro di chi ha chiesto di entrare
func update(state: Dictionary):
	update_call(state)
	var flow = state.get("flow")
	# solo il Centralinista richiama la squadra
	briefing_box.get_parent().visible = net.patch != null and flow != null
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
	briefing_info.text = "%s\nRichieste di ingresso: %d" % [hint, requests.size()]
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
		label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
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
