extends Node

const Radar := preload("res://radar.gd")

var net
var inputs := {}
var texture

func game() -> Dictionary:
	return net.state.get("game", {})

func flow() -> Dictionary:
	var value = net.state.get("flow")
	return value if value else {}

func others() -> Array:
	var me = net.state.get("me")
	return net.state.get("players", []).filter(func(p): return me == null or p.id != me.id)

func button(text, type, payload := {}) -> Array:
	return ["button", text, func(): net.action(type, payload)]

func spot() -> Dictionary:
	return {"x": randf_range(60, 700), "y": randf_range(45, 500)}

func content(station) -> Array:
	if station != "regia" and game().get("phase", "LOBBY") == "LOBBY":
		return [["text", "Sistema spento: avvia il round dalla Regia."]]
	return call(station)

func alarm(station) -> bool:
	match station:
		"regia": return game().get("host_change_target") != null and game().get("phase") == "LOBBY" or flow().get("stage") in ["CHOOSE", "DECIDE"] or flow().get("ballot") != null
		"porta": return others().any(func(p): return p.get("pending"))
		"archivio": return net.state.get("evidence", []).any(func(e): return not e.pinned)
	return false

func regia() -> Array:
	if net.token == "" or net.state.is_empty():
		return [["input", "server", net.server], ["button", "Crea lobby", create]]
	var phase: String = game().phase
	var list := []
	if phase == "LOBBY":
		list.append(["button", "Mostra link di invito", net.load_links])
		for link in net.links:
			list.append(["button", "Copia " + link, func(): DisplayServer.clipboard_set(link)])
		var phones := others().filter(func(p): return p.id in net.online)
		list.append(["text", "Telefoni online: " + ", ".join(phones.map(func(p): return p.name))])
		list.append(["text", "Base impostata" if game().origin_set else "Base non impostata"])
		list.append(["input", "coords", "lat, lon"])
		list.append(["button", "Imposta base", set_origin])
		list.append(button("Avvia round", "START_ROUND"))
		if game().get("host_change_target") != null:
			for p in phones:
				var tag := " (estratto)" if p.id == game().host_change_target else ""
				list.append(button("Centralinista: " + p.name + tag, "PICK_CENTRALINISTA", {"target": p.id}))
		return list
	if phase.begins_with("GAME_OVER") or phase == "VICTORY_TEAM":
		return [["text", "Partita finita: " + phase], ["button", "Nuova lobby", create]]
	var stage = flow().get("stage")
	if flow().get("clues"):
		list.append(["text", "Indizi: " + ", ".join(flow().clues)])
	if stage == "CHOOSE":
		list.append(button("Briefing in sede", "BRIEFING", {"mode": "base"}))
	if stage in ["BRIEFING", "DECIDE"]:
		list.append(button("Continua", "NEXT_STAGE"))
		list.append(button("Avvia voto impostore", "START_BALLOT"))
	var ballot = flow().get("ballot")
	if ballot:
		for p in ballot.people:
			list.append(button("Vota " + p.name, "BALLOT", {"target": p.id}))
	if stage in ["BRIEFING", "DECIDE"] or phase in ["ACT3", "LAST_MAN_STANDING"]:
		for entity in game().entity_catalog:
			list.append(button("Entità: " + entity, "VOTE", {"entity": entity}))
	if list.is_empty():
		list.append(["text", "Ricerca in corso."])
	return list

func porta() -> Array:
	var list := []
	for p in others():
		if not p.alive:
			continue
		if p.pending:
			list.append(button("Fai entrare " + p.name, "APPROVE_CHECKIN", {"target": p.id}))
		elif p.inside_base:
			list.append(button("Passa il ruolo a " + p.name, "HANDOFF", {"target": p.id}))
	return list if list else [["text", "Nessuno alla porta."]]

func radar() -> Array:
	var list := [["radar"]]
	if game().get("origin_set"):
		list.append(button("Spargi di nuovo prop e mostri", "SCATTER", {"radius": game().radius_m, "props": game().prop_count}))
	return list

func telefono() -> Array:
	var list := []
	for p in others():
		if p.alive and p.id in net.online:
			list.append(["button", "Richiama alla base " + p.name, func(): net.send({"type": "notice", "signal": "RETURN_BASE", "target": p.id})])
	return list if list else [["text", "Nessun telefono online."]]

func archivio() -> Array:
	var list := []
	if texture:
		list.append(["image", texture])
	var photos: Array = net.state.get("photos", [])
	for i in photos.size():
		var id: String = photos[i].id
		list.append(["button", "Guarda foto %d" % (photos.size() - i), func(): texture = await net.photo(id)])
		list.append(["button", "Fissa foto %d" % (photos.size() - i), func(): net.action("PIN_PHOTO", spot().merged({"photo": id}))])
	for e in net.state.get("evidence", []):
		var verb := "UNPIN_EVIDENCE" if e.pinned else "PIN_EVIDENCE"
		list.append(button(("Togli: " if e.pinned else "Fissa: ") + e.title, verb, {"id": e.id}))
	for found in net.signs:
		var sign_id: String = found.get_string(1)
		list.append(["button", "Indizio: " + found.get_string(2), func(): net.action("ADD_SIGN", spot().merged({"sign": sign_id}))])
	return list

func magazzino() -> Array:
	var shop = net.state.get("shop")
	if not shop:
		return [["text", "Magazzino chiuso."]]
	var list := [["text", "Crediti: %d" % shop.get("credits", 0)]]
	for item in shop.items:
		if item.get("canUse") and item.owned > 0 and item.id != "PATCH-LINK":
			list.append(["input", "text", "messaggio"])
			list.append(["button", "Usa " + item.id, func(): net.action("USE", {"item": item.id, "text": inputs.get("text", "")})])
		if not item.get("canBuy"):
			continue
		if shop.get("recipients") and item.has("gift"):
			for p in shop.recipients:
				list.append(button("%s (%d) a %s" % [item.id, item.cost, p.name], "BUY", {"item": item.id, "target": p.id}))
		else:
			list.append(button("Compra %s (%d): %s" % [item.id, item.cost, item.label], "BUY", {"item": item.id}))
	return list

func create():
	net.server = inputs.get("server", net.server).strip_edges().trim_suffix("/")
	net.create_lobby()

func set_origin():
	var parts: PackedStringArray = inputs.get("coords", "").split(",")
	if parts.size() == 2:
		net.action("SET_ORIGIN", {"lat": parts[0].to_float(), "lon": parts[1].to_float(), "source": "manual"})
	else:
		net.message.emit("Scrivi le coordinate come: 43.7696, 11.2558")
