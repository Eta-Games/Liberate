extends CanvasLayer
# Taccuino: le schede delle entità, da public/taccuino.js del ramo main.

const INK := Color("2b211c")
const RED := Color("8a2b33")
const CATCH := "Preavviso 3 s · ti prende entro 2 m"
const Board := preload("res://board.gd")
const PAGES := [
	{"name": "This Man", "image": "thisman.png", "mark": Color("6d7f8c"),
	"lore": "Compare nei sogni di persone che non si sono mai incontrate. Tutte disegnano lo stesso volto, e nessuna ricorda di averlo visto da sveglia.",
	"traits": ["Non si vede a occhio: in foto resta una nebbia bianca.", "Sparisce e riappare altrove, mai addosso a qualcuno.", "In chiamata sussurra «go to sleep»."],
	"game": ["Velocità 2,4 km/h", "Insegue il più vicino, a qualsiasi distanza", "Si teletrasporta se non ha nessuno entro 20 m", CATCH]},
	{"name": "Ciochins", "image": "ciochins.jpg", "mark": Color("a8453c"),
	"lore": "Un samurai rimasto senza padrone e senza nome da difendere. Cammina da solo da così tanto che ha dimenticato come ci si ferma.",
	"traits": ["Velocissimo.", "In foto corre in lontananza, lasciando scie.", "In chiamata si sente la spada squarciare l’aria."],
	"game": ["Velocità 9 km/h", "Ti nota entro 20 m", "Se ti perde torna verso la base", CATCH]},
	{"name": "Pacciani", "image": "pacciani.jpg", "mark": Color("4d5a4a"),
	"lore": "Porta un sette sulla maschera e non ha mai spiegato cosa conta. Quando sceglie qualcuno, per lui il resto del mondo smette di esistere.",
	"traits": ["Lento ma ostinato.", "In foto è un fumo denso, nero e bluastro."],
	"game": ["Velocità 5 km/h", "Ti punta entro 20 m", "Ti insegue per 3 minuti, anche da lontano", "Ti molla se rientri in base o ti salva l’angelo custode", CATCH]},
	{"name": "Lo gnomo", "image": "gnomo.jpg", "mark": Color("b08a3e"),
	"lore": "Nessuno sa che faccia avesse, perché non ce l’ha più. Si trascina dietro la sua cagna rossa e aspetta dietro agli alberi, dove non guardate mai.",
	"traits": ["Passi brevi e continui.", "In foto spunta da dietro un ostacolo, oppure lascia la sua cagna in mezzo al passo."],
	"game": ["Velocità 7 km/h", "Ti nota entro 20 m", "Se ti perde torna verso la base", CATCH]},
]

var current := 0
var book := Control.new()
var left := VBoxContainer.new()
var right := VBoxContainer.new()
var serif := SystemFont.new()

func _ready():
	layer = 3
	serif.font_names = PackedStringArray(["Georgia", "Times New Roman", "DejaVu Serif", "serif"])
	var shade := ColorRect.new()
	shade.color = Color(0, 0, 0, 0.75)
	shade.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	add_child(shade)
	var center := CenterContainer.new()
	center.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	shade.add_child(center)
	book.custom_minimum_size = Vector2(1100, 660)
	book.pivot_offset = book.custom_minimum_size / 2
	center.add_child(book)
	box(Rect2(0, 0, 1040, 660), Color("3a2015"), 18)   # copertina in pelle
	for i in PAGES.size():   # segnalibri
		var tab := Button.new()
		tab.position = Vector2(1028, 50 + i * 92)
		tab.size = Vector2(62, 76)
		tab.text = str(i + 1)
		tab.focus_mode = Control.FOCUS_NONE
		for state in ["normal", "hover", "pressed"]:
			tab.add_theme_stylebox_override(state, flat(PAGES[i].mark.lightened(0.15 if state == "hover" else 0.0), 6))
		tab.pressed.connect(show_page.bind(i))
		book.add_child(tab)
	var paper := paper_texture()
	for side in [[left, 22], [right, 522]]:
		var sheet := TextureRect.new()
		sheet.texture = paper
		sheet.position = Vector2(side[1], 18)
		sheet.size = Vector2(496, 624)
		book.add_child(sheet)
		side[0].position = Vector2(side[1] + 62, 38)
		side[0].size = Vector2(408, 590)
		book.add_child(side[0])
	box(Rect2(514, 18, 12, 624), Color(0, 0, 0, 0.25), 0)   # piega centrale
	hide()

func flat(color: Color, radius: int) -> StyleBoxFlat:
	var style := StyleBoxFlat.new()
	style.bg_color = color
	style.set_corner_radius_all(radius)
	return style

func box(rect: Rect2, color: Color, radius: int):
	var panel := Panel.new()
	panel.position = rect.position
	panel.size = rect.size
	panel.add_theme_stylebox_override("panel", flat(color, radius))
	panel.mouse_filter = Control.MOUSE_FILTER_IGNORE
	book.add_child(panel)

# carta a righe con il margine rosso
func paper_texture() -> ImageTexture:
	var image := Image.create_empty(496, 624, false, Image.FORMAT_RGBA8)
	var noise := FastNoiseLite.new()
	noise.frequency = 0.02
	for y in 624:
		for x in 496:
			var color := Color("f1e6cf").darkened(maxf(noise.get_noise_2d(x, y), 0.0) * 0.12)
			if y % 26 == 25:
				color = color.lerp(Color("a9977a"), 0.45)
			if x == 46 or x == 47:
				color = color.lerp(Color("c9575f"), 0.6)
			image.set_pixel(x, y, color)
	return ImageTexture.create_from_image(image)

func write(page: Control, text: String, size := 16, color := INK):
	var label := Label.new()
	label.text = text
	label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	label.add_theme_font_override("font", serif)
	label.add_theme_font_size_override("font_size", size)
	label.add_theme_color_override("font_color", color)
	page.add_child(label)

func show_page(index: int):
	current = posmod(index, PAGES.size())
	var entry: Dictionary = PAGES[current]
	for page in [left, right]:
		for child in page.get_children():
			child.free()
	write(left, entry.name, 34)
	# polaroid un po' storta
	var holder := Control.new()
	holder.custom_minimum_size = Vector2(408, 300)
	left.add_child(holder)
	var photo := PanelContainer.new()
	var white := flat(Color.WHITE, 2)
	white.set_content_margin_all(10)
	white.content_margin_bottom = 32
	white.shadow_size = 8
	white.shadow_color = Color(0, 0, 0, 0.35)
	photo.add_theme_stylebox_override("panel", white)
	photo.position = Vector2(70, 18)
	photo.rotation = -0.035
	var picture := TextureRect.new()
	picture.texture = load("res://assets/taccuino/" + entry.image)
	picture.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	picture.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	picture.custom_minimum_size = Vector2(240, 230)
	photo.add_child(picture)
	holder.add_child(photo)
	write(left, entry.lore, 18)
	write(right, "Tratti caratteristici", 20, RED)
	write(right, "• " + "\n• ".join(entry.traits))
	write(right, "Indizi", 20, RED)
	var signs: Array = Board.ENTITIES[entry.name].map(func(id): return Board.SIGNS[id])
	write(right, "• " + "\n• ".join(signs))
	write(right, "Variabili di gioco", 20, RED)
	write(right, "• " + "\n• ".join(entry.game))
	write(right, "A / D sfoglia  ·  TAB chiudi        %d / %d" % [current + 1, PAGES.size()], 14, RED)

func open():
	show_page(current)
	show()

func turn(step: int):
	show_page(current + step)
	book.scale.x = 0.94
	create_tween().tween_property(book, "scale:x", 1.0, 0.15)
