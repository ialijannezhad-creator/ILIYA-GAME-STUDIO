extends SceneTree

func _initialize() -> void:
	var project_scene: PackedScene = load("res://main.tscn")
	assert(project_scene != null, "Main scene must load")
	var instance: Node = project_scene.instantiate()
	assert(instance != null, "Main scene must instantiate")
	root.add_child(instance)
	await process_frame

	assert(instance.find_child("PBR_Mountain_Terrain", true, false) != null, "PBR mountain terrain must be created")
	assert(instance.find_child("ImportedRallyVehicle", true, false) != null, "Generated hero vehicle GLB must be loaded")
	var car := instance.get("car") as VehicleBody3D
	assert(car != null, "VehicleBody3D must be created")
	var wheel_count := 0
	for child in car.get_children():
		if child is VehicleWheel3D:
			wheel_count += 1
	assert(wheel_count == 4, "The rally car must have four physics wheels")
	var multimesh_count := 0
	for child in instance.get_children():
		if child is MultiMeshInstance3D:
			multimesh_count += 1
	assert(multimesh_count >= 5, "Batched environment instances must be created")
	print("RALLY_HORIZON_GODOT_SMOKE_OK: hero_glb=true, physics_wheels=4, batched_environment=true")
	quit(0)
