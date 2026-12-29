extends CanvasLayer
# La mappa appesa sulla torre: si usa come la bacheca (E davanti, E o Esc per chiudere).

const TacMap := preload("res://tacmap.gd")
const AT := Vector3(0, 8.5, -2.75)

var view := TacMap.new()   # quella a schermo
var wall_view := TacMap.new()   # quella sul pannello, sempre aggiornata
var counts := Label.new()

func _ready():
	layer = 2
	var back := ColorRect.new()
	back.color = Color(0.07, 0.05, 0.045, 0.93)
	back.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	back.offset_left = 30
	back.offset_top = 50
	back.offset_right = -30
	back.offset_bottom = -50
	add_child(back)
	var row := HBoxContainer.new()
	row.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	row.offset_left = 40
	row.offset_top = 60
	row.offset_right = -40
	row.offset_bottom = -60
	add_child(row)
	view.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	row.add_child(view)
	var side := VBoxContainer.new()
	side.custom_minimum_size.x = 260
	row.add_child(side)
	var help := Label.new()
	help.text = "[E] o [Esc] chiudi\nRotella: zoom, trascina: sposta\n\nTurchese: giocatore\nGiallo: prop\nViola: mostro\n"
	side.add_child(help)
	side.add_child(counts)
	var button := Button.new()
	button.text = "Inquadra l'area"
	button.focus_mode = Control.FOCUS_NONE
	button.pressed.connect(func(): view.fit())
	side.add_child(button)
	hide()

func build_wall() -> Node3D:
	var root := Node3D.new()
	root.position = AT
	var screen := SubViewport.new()
	screen.size = Vector2i(900, 600)
	screen.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	root.add_child(screen)
	wall_view.size = Vector2(900, 600)
	screen.add_child(wall_view)
	var frame := MeshInstance3D.new()
	var box := BoxMesh.new()
	box.size = Vector3(1.9, 1.3, 0.05)
	var wood := StandardMaterial3D.new()
	wood.albedo_color = Color("5a3d26")
	box.material = wood
	frame.mesh = box
	frame.position.z = -0.03
	root.add_child(frame)
	var sheet := MeshInstance3D.new()
	var quad := QuadMesh.new()
	quad.size = Vector2(1.8, 1.2)
	var paint := StandardMaterial3D.new()
	paint.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	paint.albedo_texture = screen.get_texture()
	quad.material = paint
	sheet.mesh = quad
	root.add_child(sheet)
	return root

func apply(state: Dictionary, online: Array):
	var me: String = state.me.id if state.get("me") else ""
	var players: Array = state.players.filter(func(p): return p.id != me)
	var props: Array = state.get("props") if state.get("props") else []
	var monsters: Array = state.get("entities") if state.get("entities") else []
	for map in [view, wall_view]:
		var first: bool = map.game.get("origin_lat") == null
		map.props = props
		map.monsters = monsters
		map.update_state(state.game, players, online)
		if first:
			map.fit()
	counts.text = "Giocatori: %d\nProp da prendere: %d\nMostri: %d\n" % [players.size(), props.filter(func(p): return p.get("collected_by") == null).size(), monsters.size()]
