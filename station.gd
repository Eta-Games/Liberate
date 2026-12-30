extends CanvasLayer
# Base delle postazioni della baracca: ci si avvicina, E, e il menu compare a destra (non a schermo intero).

const UI := preload("res://ui_theme.gd")

var width := 380.0
var heading := ""
var accent := Color("d39a5b")
var net: Node
var panel := PanelContainer.new()
var box := VBoxContainer.new()

func _ready():
	layer = 2
	var root := Control.new()
	root.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	root.mouse_filter = Control.MOUSE_FILTER_IGNORE
	root.theme = UI.make(accent)
	add_child(root)
	var style := UI.flat(Color(0.045, 0.04, 0.045, 0.95), accent, 0, 16)
	style.set_corner_radius_all(0)
	style.border_width_left = 3
	style.content_margin_top = 52
	panel.add_theme_stylebox_override("panel", style)
	root.add_child(panel)
	var column := VBoxContainer.new()
	panel.add_child(column)
	var title := text(column, heading)
	title.add_theme_font_size_override("font_size", 34)
	title.add_theme_color_override("font_color", accent)
	var line := ColorRect.new()
	line.color = Color(accent, 0.5)
	line.custom_minimum_size.y = 2
	column.add_child(line)
	var scroll := ScrollContainer.new()
	scroll.size_flags_vertical = Control.SIZE_EXPAND_FILL
	scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	column.add_child(scroll)
	box.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	scroll.add_child(box)
	text(column, "[E] / [Esc]  chiudi").add_theme_color_override("font_color", UI.DIM)
	build()
	hide()

# ogni postazione ci mette il suo contenuto
func build():
	pass

func card(caption := "") -> VBoxContainer:
	var frame := PanelContainer.new()
	box.add_child(frame)
	var inside := VBoxContainer.new()
	frame.add_child(inside)
	if caption != "":
		text(inside, caption).add_theme_color_override("font_color", accent)
	return inside

func text(parent: Node, value: String) -> Label:
	var label := Label.new()
	label.text = value
	label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	parent.add_child(label)
	return label

func button(parent: Node, value: String, action := Callable()) -> Button:
	var b := Button.new()
	b.text = value
	b.focus_mode = Control.FOCUS_NONE
	if action.is_valid():
		b.pressed.connect(action)
	parent.add_child(b)
	return b

func open():
	show()
	panel.set_anchors_and_offsets_preset(Control.PRESET_RIGHT_WIDE)
	panel.offset_left = 0
	panel.offset_right = width
	var slide := create_tween().set_parallel().set_trans(Tween.TRANS_CUBIC)
	slide.tween_property(panel, "offset_left", -width, 0.25)
	slide.tween_property(panel, "offset_right", 0.0, 0.25)

func close():
	hide()
