extends CanvasLayer
# La mappa appesa sulla torre: si guarda da vicino come la bacheca (E davanti, E o Esc per chiudere).

const TacMap := preload("res://tacmap.gd")
const AT := Vector3(0, 8.5, -2.75)

var view := TacMap.new()   # quella a schermo
var wall_view := TacMap.new()   # quella sul pannello, sempre aggiornata
var counts := Label.new()

const MENU_WIDTH := 340.0
const SURFACE := Vector2(1.8, 1.2)   # foglio della mappa, in metri
const PIXELS := Vector2(900, 600)    # risoluzione del pannello
var menu := PanelContainer.new()

func _ready():
	layer = 2
	# niente schermo pieno: la mappa sta esattamente sopra il pannello vero, il menu a destra
	var root := Control.new()
	root.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	root.mouse_filter = Control.MOUSE_FILTER_IGNORE
	root.theme = preload("res://ui_theme.gd").make(Color("d39a5b"))
	add_child(root)
	root.add_child(view)
	view.custom_minimum_size = Vector2.ZERO
	view.size = PIXELS

	var style := StyleBoxFlat.new()
	style.bg_color = Color(0.07, 0.05, 0.045, 0.93)
	style.border_color = Color("8a603c")
	style.border_width_left = 3
	style.set_content_margin_all(14)
	menu.add_theme_stylebox_override("panel", style)
	root.add_child(menu)
	var side := VBoxContainer.new()
	menu.add_child(side)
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

# la mappa si sovrappone al rettangolo che il pannello occupa sullo schermo
func open(rect: Rect2):
	view.zoom = wall_view.zoom
	view.center = wall_view.center
	view.position = rect.position
	view.scale = rect.size / PIXELS
	view.queue_redraw()
	show()
	menu.set_anchors_and_offsets_preset(Control.PRESET_RIGHT_WIDE)
	menu.offset_left = 0
	menu.offset_right = MENU_WIDTH
	var slide := create_tween().set_parallel().set_trans(Tween.TRANS_CUBIC)
	slide.tween_property(menu, "offset_left", -MENU_WIDTH, 0.25)
	slide.tween_property(menu, "offset_right", 0.0, 0.25)

# zoom e posizione scelti restano sul pannello
func close():
	wall_view.zoom = view.zoom
	wall_view.center = view.center
	wall_view.queue_redraw()
	hide()

func build_wall() -> Node3D:
	var root := Node3D.new()
	root.position = AT
	var screen := SubViewport.new()
	screen.size = Vector2i(PIXELS)
	screen.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	root.add_child(screen)
	wall_view.size = PIXELS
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
