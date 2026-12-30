extends CanvasLayer
# Base delle postazioni della baracca: ci si avvicina, E, e il menu compare a destra (non a schermo intero).

const MENU_WIDTH := 340.0

var net: Node
var panel := PanelContainer.new()
var box := VBoxContainer.new()

func _ready():
	layer = 2
	var root := Control.new()
	root.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	root.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(root)
	var style := StyleBoxFlat.new()
	style.bg_color = Color(0.07, 0.05, 0.045, 0.93)
	style.border_color = Color("8a603c")
	style.border_width_left = 3
	style.set_content_margin_all(12)
	style.content_margin_top = 56
	panel.add_theme_stylebox_override("panel", style)
	root.add_child(panel)
	var scroll := ScrollContainer.new()
	scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	panel.add_child(scroll)
	box.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	scroll.add_child(box)
	text(box, "[E] o [Esc] chiudi")
	build()
	hide()

# ogni postazione ci mette il suo contenuto
func build():
	pass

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
	panel.offset_right = MENU_WIDTH
	var slide := create_tween().set_parallel().set_trans(Tween.TRANS_CUBIC)
	slide.tween_property(panel, "offset_left", -MENU_WIDTH, 0.25)
	slide.tween_property(panel, "offset_right", 0.0, 0.25)

func close():
	hide()
