extends SceneTree

func _initialize() -> void:
	var project_scene: PackedScene = load("res://main.tscn")
	assert(project_scene != null, "Main scene must load")
	var instance: Node = project_scene.instantiate()
	assert(instance != null, "Main scene must instantiate")
	root.add_child(instance)
	await process_frame
	assert(instance.get_child_count() > 0, "World should be created at runtime")
	print("RALLY_HORIZON_GODOT_SMOKE_OK")
	quit(0)
