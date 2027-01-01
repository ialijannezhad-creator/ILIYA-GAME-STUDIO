#!/usr/bin/env python3
"""Structural GLB/glTF asset auditor. Standard-library only; no rendering."""
from __future__ import annotations

import argparse
import base64
import json
import math
import struct
import sys
from pathlib import Path
from typing import Any
from urllib.parse import unquote, urlsplit

JSON_CHUNK = 0x4E4F534A
BIN_CHUNK = 0x004E4942
SUPPORTED = {".gltf", ".glb"}


def issue(items: list[dict[str, str]], severity: str, code: str, message: str) -> None:
    items.append({"severity": severity, "code": code, "message": message})


def load_document(path: Path, issues: list[dict[str, str]]) -> tuple[dict[str, Any] | None, bytes | None]:
    raw = path.read_bytes()
    if path.suffix.lower() == ".glb" or raw[:4] == b"glTF":
        if len(raw) < 12:
            issue(issues, "error", "GLB_HEADER_TRUNCATED", "GLB header is shorter than 12 bytes.")
            return None, None
        magic, version, declared_length = struct.unpack_from("<4sII", raw, 0)
        if magic != b"glTF":
            issue(issues, "error", "GLB_BAD_MAGIC", "File extension is .glb but the GLB magic is invalid.")
            return None, None
        if version != 2:
            issue(issues, "error", "GLB_UNSUPPORTED_VERSION", f"GLB container version {version} is not supported; expected 2.")
        if declared_length != len(raw):
            issue(issues, "error", "GLB_LENGTH_MISMATCH", f"Header declares {declared_length} bytes, but file contains {len(raw)}.")
        offset = 12
        document = None
        binary_chunk = None
        chunk_number = 0
        while offset < len(raw):
            if offset + 8 > len(raw):
                issue(issues, "error", "GLB_CHUNK_HEADER_TRUNCATED", "A GLB chunk header is incomplete.")
                break
            chunk_length, chunk_type = struct.unpack_from("<II", raw, offset)
            offset += 8
            end = offset + chunk_length
            if end > len(raw):
                issue(issues, "error", "GLB_CHUNK_OUT_OF_BOUNDS", "A GLB chunk extends beyond the file.")
                break
            chunk = raw[offset:end]
            if chunk_number == 0 and chunk_type != JSON_CHUNK:
                issue(issues, "error", "GLB_JSON_NOT_FIRST", "The first GLB chunk must contain JSON.")
            if chunk_type == JSON_CHUNK:
                if document is not None:
                    issue(issues, "warning", "GLB_MULTIPLE_JSON", "More than one JSON chunk was found; only the first is used.")
                else:
                    try:
                        document = json.loads(chunk.decode("utf-8").rstrip(" \\t\\r\\n\\0"))
                    except (UnicodeDecodeError, json.JSONDecodeError) as exc:
                        issue(issues, "error", "GLB_INVALID_JSON", f"Could not parse GLB JSON chunk: {exc}")
            elif chunk_type == BIN_CHUNK and binary_chunk is None:
                binary_chunk = chunk
            offset = end
            chunk_number += 1
        if document is None:
            issue(issues, "error", "GLB_JSON_MISSING", "No readable JSON chunk was found.")
            return None, binary_chunk
        if not isinstance(document, dict):
            issue(issues, "error", "GLTF_ROOT_INVALID", "The glTF JSON root must be an object.")
            return None, binary_chunk
        return document, binary_chunk
    try:
        document = json.loads(raw.decode("utf-8-sig"))
    except (UnicodeDecodeError, json.JSONDecodeError) as exc:
        issue(issues, "error", "GLTF_INVALID_JSON", f"Could not parse glTF JSON: {exc}")
        return None, None
    if not isinstance(document, dict):
        issue(issues, "error", "GLTF_ROOT_INVALID", "The glTF JSON root must be an object.")
        return None, None
    return document, None


def valid_index(items: Any, index: Any) -> bool:
    return isinstance(index, int) and not isinstance(index, bool) and isinstance(items, list) and 0 <= index < len(items)


def texture_dimensions(path: Path) -> tuple[int, int] | None:
    """Read common PNG/JPEG dimensions without decoding the complete image."""
    try:
        with path.open("rb") as stream:
            head = stream.read(32)
            if head.startswith(b"\x89PNG\r\n\x1a\n") and len(head) >= 24:
                return struct.unpack(">II", head[16:24])
            if not head.startswith(b"\xff\xd8"):
                return None
            stream.seek(2)
            consumed = 2
            while consumed < 1_000_000:
                marker_start = stream.read(1)
                if not marker_start:
                    break
                consumed += 1
                if marker_start != b"\xff":
                    continue
                marker = stream.read(1)
                if not marker:
                    break
                consumed += 1
                while marker == b"\xff":
                    marker = stream.read(1)
                    consumed += 1
                code = marker[0]
                if code in (0xD8, 0xD9) or 0xD0 <= code <= 0xD7:
                    continue
                length_bytes = stream.read(2)
                if len(length_bytes) != 2:
                    break
                length = struct.unpack(">H", length_bytes)[0]
                consumed += 2
                if code in (0xC0, 0xC1, 0xC2, 0xC3, 0xC5, 0xC6, 0xC7, 0xC9, 0xCA, 0xCB, 0xCD, 0xCE, 0xCF):
                    data = stream.read(5)
                    if len(data) == 5:
                        height, width = struct.unpack(">HH", data[1:5])
                        return width, height
                    break
                stream.seek(max(0, length - 2), 1)
                consumed += max(0, length - 2)
    except OSError:
        return None
    return None


def resource_info(uri: Any, model_dir: Path, label: str, issues: list[dict[str, str]]) -> dict[str, Any]:
    result: dict[str, Any] = {"label": label, "uri": uri if isinstance(uri, str) else None, "status": "embedded-or-unspecified"}
    if not isinstance(uri, str) or not uri:
        return result
    if uri.startswith("data:"):
        try:
            metadata, payload = uri.split(",", 1)
            if ";base64" in metadata:
                size = max(0, (len(payload.rstrip("=")) * 3) // 4)
            else:
                size = len(unquote(payload).encode("utf-8"))
            result.update(status="data-uri", bytes=size)
        except ValueError:
            result["status"] = "invalid-data-uri"
            issue(issues, "error", "RESOURCE_DATA_URI_INVALID", f"{label} contains a malformed data URI.")
        return result
    parsed = urlsplit(uri)
    if parsed.scheme or parsed.netloc:
        result["status"] = "remote-not-fetched"
        issue(issues, "warning", "RESOURCE_REMOTE_NOT_FETCHED", f"{label} uses a remote URI; the auditor does not download network resources.")
        return result
    relative = Path(unquote(parsed.path))
    if relative.is_absolute():
        result["status"] = "absolute-path"
        issue(issues, "error", "RESOURCE_ABSOLUTE_PATH", f"{label} uses an absolute filesystem path.")
        return result
    resolved = (model_dir / relative).resolve()
    root = model_dir.resolve()
    try:
        resolved.relative_to(root)
    except ValueError:
        result["status"] = "path-escape"
        issue(issues, "error", "RESOURCE_PATH_ESCAPE", f"{label} points outside the asset folder.")
        return result
    if not resolved.is_file():
        result["status"] = "missing"
        issue(issues, "error", "RESOURCE_MISSING", f"{label} references missing file: {relative.as_posix()}")
        return result
    result.update(status="ok", bytes=resolved.stat().st_size, resolved_path=relative.as_posix())
    dimensions = texture_dimensions(resolved)
    if dimensions:
        result.update(width=dimensions[0], height=dimensions[1])
    return result


def inspect_asset(path: Path, budgets: dict[str, float | int]) -> dict[str, Any]:
    issues: list[dict[str, str]] = []
    try:
        document, binary_chunk = load_document(path, issues)
    except OSError as exc:
        issue(issues, "error", "FILE_READ_FAILED", str(exc))
        document, binary_chunk = None, None
    if document is None:
        return {"file": str(path), "format": path.suffix.lower().lstrip("."), "issues": issues}

    asset_meta = document.get("asset") if isinstance(document.get("asset"), dict) else {}
    if asset_meta.get("version") != "2.0":
        issue(issues, "error", "GLTF_VERSION_UNSUPPORTED", f"glTF asset.version is {asset_meta.get('version')!r}; expected '2.0'.")
    arrays = {key: document.get(key, []) if isinstance(document.get(key, []), list) else [] for key in (
        "accessors", "bufferViews", "buffers", "images", "textures", "materials", "meshes",
        "nodes", "scenes", "skins", "animations"
    )}
    for key in arrays:
        if key in document and not isinstance(document[key], list):
            issue(issues, "error", "ARRAY_FIELD_INVALID", f"'{key}' must be an array.")

    resources: list[dict[str, Any]] = []
    for i, buffer in enumerate(arrays["buffers"]):
        if not isinstance(buffer, dict):
            issue(issues, "error", "BUFFER_INVALID", f"buffers[{i}] must be an object.")
            continue
        uri = buffer.get("uri")
        if uri is None and binary_chunk is not None:
            info = {"label": f"buffer[{i}]", "uri": None, "status": "glb-binary-chunk", "bytes": len(binary_chunk)}
        else:
            info = resource_info(uri, path.parent, f"buffer[{i}]", issues)
        resources.append(info)
        declared = buffer.get("byteLength")
        if isinstance(declared, int) and isinstance(info.get("bytes"), int) and declared > info["bytes"]:
            issue(issues, "error", "BUFFER_TOO_SHORT", f"buffer[{i}] declares {declared} bytes but its resource has {info['bytes']}.")

    for i, view in enumerate(arrays["bufferViews"]):
        if not isinstance(view, dict):
            issue(issues, "error", "BUFFERVIEW_INVALID", f"bufferViews[{i}] must be an object.")
            continue
        if not valid_index(arrays["buffers"], view.get("buffer")):
            issue(issues, "error", "BUFFERVIEW_BUFFER_INVALID", f"bufferViews[{i}] references an invalid buffer.")
        if not isinstance(view.get("byteLength"), int) or view.get("byteLength", -1) < 0:
            issue(issues, "error", "BUFFERVIEW_LENGTH_INVALID", f"bufferViews[{i}].byteLength must be a non-negative integer.")

    image_resources: list[dict[str, Any]] = []
    for i, image in enumerate(arrays["images"]):
        if not isinstance(image, dict):
            issue(issues, "error", "IMAGE_INVALID", f"images[{i}] must be an object.")
            continue
        if "uri" in image:
            info = resource_info(image.get("uri"), path.parent, f"image[{i}]", issues)
        elif valid_index(arrays["bufferViews"], image.get("bufferView")):
            info = {"label": f"image[{i}]", "status": "buffer-view-embedded"}
        else:
            info = {"label": f"image[{i}]", "status": "invalid-or-missing-source"}
            issue(issues, "error", "IMAGE_SOURCE_INVALID", f"image[{i}] needs a URI or a valid bufferView.")
        image_resources.append(info)
        resources.append(info)

    accessor_total = 0
    for i, accessor in enumerate(arrays["accessors"]):
        if not isinstance(accessor, dict):
            issue(issues, "error", "ACCESSOR_INVALID", f"accessors[{i}] must be an object.")
            continue
        count = accessor.get("count")
        if not isinstance(count, int) or count < 0:
            issue(issues, "error", "ACCESSOR_COUNT_INVALID", f"accessors[{i}].count must be a non-negative integer.")
        else:
            accessor_total += count
        if "bufferView" in accessor and not valid_index(arrays["bufferViews"], accessor.get("bufferView")):
            issue(issues, "error", "ACCESSOR_BUFFERVIEW_INVALID", f"accessors[{i}] references an invalid bufferView.")

    mesh_details: list[dict[str, Any]] = []
    total_primitives = total_triangles = total_vertices = 0
    for mesh_i, mesh in enumerate(arrays["meshes"]):
        if not isinstance(mesh, dict):
            issue(issues, "error", "MESH_INVALID", f"meshes[{mesh_i}] must be an object.")
            continue
        primitives = mesh.get("primitives", [])
        if not isinstance(primitives, list):
            issue(issues, "error", "PRIMITIVES_INVALID", f"meshes[{mesh_i}].primitives must be an array.")
            continue
        mesh_primitives = mesh_triangles = mesh_vertices = 0
        for primitive_i, primitive in enumerate(primitives):
            if not isinstance(primitive, dict):
                issue(issues, "error", "PRIMITIVE_INVALID", f"meshes[{mesh_i}].primitives[{primitive_i}] must be an object.")
                continue
            mesh_primitives += 1
            mode = primitive.get("mode", 4)
            attributes = primitive.get("attributes", {})
            if not isinstance(attributes, dict):
                attributes = {}
                issue(issues, "error", "ATTRIBUTES_INVALID", f"Mesh {mesh_i} primitive {primitive_i} attributes must be an object.")
            for attribute_name, attribute_index in attributes.items():
                if not valid_index(arrays["accessors"], attribute_index):
                    issue(issues, "error", "ATTRIBUTE_ACCESSOR_INVALID", f"Mesh {mesh_i} primitive {primitive_i} attribute {attribute_name} references an invalid accessor.")
            pos_index = attributes.get("POSITION")
            vertex_count = 0
            if not valid_index(arrays["accessors"], pos_index):
                issue(issues, "error", "POSITION_ACCESSOR_INVALID", f"Mesh {mesh_i} primitive {primitive_i} has no valid POSITION accessor.")
            else:
                accessor = arrays["accessors"][pos_index]
                vertex_count = accessor.get("count", 0) if isinstance(accessor, dict) else 0
            index_index = primitive.get("indices")
            element_count = vertex_count
            if index_index is not None:
                if not valid_index(arrays["accessors"], index_index):
                    issue(issues, "error", "INDEX_ACCESSOR_INVALID", f"Mesh {mesh_i} primitive {primitive_i} references an invalid index accessor.")
                    element_count = 0
                else:
                    element_count = arrays["accessors"][index_index].get("count", 0)
            triangles = 0
            if mode == 4:
                triangles = element_count // 3
                if element_count % 3:
                    issue(issues, "warning", "TRIANGLE_COUNT_REMAINDER", f"Mesh {mesh_i} primitive {primitive_i} has {element_count} triangle-list elements; remainder ignored.")
            elif mode in (5, 6):
                triangles = max(0, element_count - 2)
            elif mode not in (0, 1, 2, 3):
                issue(issues, "warning", "PRIMITIVE_MODE_UNKNOWN", f"Mesh {mesh_i} primitive {primitive_i} uses unknown primitive mode {mode!r}.")
            material_index = primitive.get("material")
            if material_index is not None and not valid_index(arrays["materials"], material_index):
                issue(issues, "error", "MATERIAL_INDEX_INVALID", f"Mesh {mesh_i} primitive {primitive_i} references an invalid material.")
            mesh_vertices += vertex_count
            mesh_triangles += triangles
        mesh_details.append({
            "index": mesh_i, "name": mesh.get("name", f"Mesh {mesh_i}"),
            "primitives": mesh_primitives, "vertices": mesh_vertices, "triangles": mesh_triangles,
        })
        total_primitives += mesh_primitives
        total_vertices += mesh_vertices
        total_triangles += mesh_triangles

    material_details = []
    texture_slots = 0
    for i, material in enumerate(arrays["materials"]):
        if not isinstance(material, dict):
            continue
        pbr = material.get("pbrMetallicRoughness", {})
        slots = []
        if isinstance(pbr, dict):
            for slot in ("baseColorTexture", "metallicRoughnessTexture"):
                value = pbr.get(slot)
                if isinstance(value, dict) and "index" in value:
                    slots.append((slot, value["index"]))
        for slot in ("normalTexture", "occlusionTexture", "emissiveTexture"):
            value = material.get(slot)
            if isinstance(value, dict) and "index" in value:
                slots.append((slot, value["index"]))
        for slot_name, texture_index in slots:
            texture_slots += 1
            if not valid_index(arrays["textures"], texture_index):
                issue(issues, "error", "TEXTURE_INDEX_INVALID", f"materials[{i}].{slot_name} references an invalid texture.")
            else:
                source = arrays["textures"][texture_index].get("source") if isinstance(arrays["textures"][texture_index], dict) else None
                if source is not None and not valid_index(arrays["images"], source):
                    issue(issues, "error", "TEXTURE_SOURCE_INVALID", f"textures[{texture_index}] references an invalid image.")
        material_details.append({
            "index": i, "name": material.get("name", f"Material {i}"),
            "texture_slots": len(slots),
            "alpha_mode": material.get("alphaMode", "OPAQUE"),
            "double_sided": bool(material.get("doubleSided", False)),
        })

    animation_details = []
    total_channels = 0
    for i, animation in enumerate(arrays["animations"]):
        if not isinstance(animation, dict):
            continue
        channels = animation.get("channels", [])
        paths: dict[str, int] = {}
        valid_channels = 0
        samplers = animation.get("samplers", [])
        if not isinstance(samplers, list):
            issue(issues, "error", "ANIMATION_SAMPLERS_INVALID", f"animations[{i}].samplers must be an array.")
            samplers = []
        for sampler_i, sampler in enumerate(samplers):
            if not isinstance(sampler, dict) or not valid_index(arrays["accessors"], sampler.get("input")) or not valid_index(arrays["accessors"], sampler.get("output")):
                issue(issues, "error", "ANIMATION_SAMPLER_ACCESSOR_INVALID", f"animations[{i}].samplers[{sampler_i}] references an invalid input/output accessor.")
        for channel in channels if isinstance(channels, list) else []:
            target = channel.get("target", {}) if isinstance(channel, dict) else {}
            target_path = target.get("path", "unknown") if isinstance(target, dict) else "unknown"
            paths[target_path] = paths.get(target_path, 0) + 1
            sampler_index = channel.get("sampler") if isinstance(channel, dict) else None
            if isinstance(target, dict) and valid_index(arrays["nodes"], target.get("node")) and valid_index(samplers, sampler_index):
                valid_channels += 1
            else:
                issue(issues, "error", "ANIMATION_REFERENCE_INVALID", f"animations[{i}] contains a channel with an invalid node or sampler reference.")
        total_channels += len(channels) if isinstance(channels, list) else 0
        animation_details.append({
            "index": i, "name": animation.get("name", f"Animation {i}"),
            "channels": len(channels) if isinstance(channels, list) else 0,
            "valid_channels": valid_channels, "target_paths": paths,
        })

    joint_counts = []
    for i, skin in enumerate(arrays["skins"]):
        joints = skin.get("joints", []) if isinstance(skin, dict) else []
        if not isinstance(joints, list):
            issue(issues, "error", "SKIN_JOINTS_INVALID", f"skins[{i}].joints must be an array.")
            joints = []
        for joint in joints:
            if not valid_index(arrays["nodes"], joint):
                issue(issues, "error", "SKIN_JOINT_INVALID", f"skins[{i}] contains an invalid joint node index.")
        if "skeleton" in skin and not valid_index(arrays["nodes"], skin.get("skeleton")):
            issue(issues, "error", "SKIN_SKELETON_INVALID", f"skins[{i}] references an invalid skeleton node.")
        if "inverseBindMatrices" in skin and not valid_index(arrays["accessors"], skin.get("inverseBindMatrices")):
            issue(issues, "error", "SKIN_BIND_ACCESSOR_INVALID", f"skins[{i}] references an invalid inverseBindMatrices accessor.")
        joint_counts.append(len(joints))
    max_joints = max(joint_counts, default=0)

    for i, node in enumerate(arrays["nodes"]):
        if not isinstance(node, dict):
            continue
        if "mesh" in node and not valid_index(arrays["meshes"], node.get("mesh")):
            issue(issues, "error", "NODE_MESH_INVALID", f"nodes[{i}] references an invalid mesh.")
        if "skin" in node and not valid_index(arrays["skins"], node.get("skin")):
            issue(issues, "error", "NODE_SKIN_INVALID", f"nodes[{i}] references an invalid skin.")
        for child in node.get("children", []) if isinstance(node.get("children", []), list) else []:
            if not valid_index(arrays["nodes"], child):
                issue(issues, "error", "NODE_CHILD_INVALID", f"nodes[{i}] contains an invalid child node index.")

    for scene_i, scene in enumerate(arrays["scenes"]):
        roots = scene.get("nodes", []) if isinstance(scene, dict) else []
        if not isinstance(roots, list):
            issue(issues, "error", "SCENE_NODES_INVALID", f"scenes[{scene_i}].nodes must be an array.")
            continue
        for node_index in roots:
            if not valid_index(arrays["nodes"], node_index):
                issue(issues, "error", "SCENE_NODE_INVALID", f"scenes[{scene_i}] contains an invalid root node.")
    if "scene" in document and not valid_index(arrays["scenes"], document.get("scene")):
        issue(issues, "error", "DEFAULT_SCENE_INVALID", "The default scene index is invalid.")

    texture_bytes = sum(r.get("bytes", 0) for r in image_resources if isinstance(r.get("bytes"), int))
    texture_dimensions_list = [
        {"image": i, "width": r["width"], "height": r["height"]}
        for i, r in enumerate(image_resources) if "width" in r and "height" in r
    ]
    budget_warnings = []
    checks = [
        ("max_triangles", total_triangles, "triangle count"),
        ("max_texture_mb", texture_bytes / (1024 * 1024), "external/data-URI image bytes (MiB)"),
        ("max_joints", max_joints, "joints in the largest skin"),
    ]
    for key, actual, label in checks:
        limit = budgets.get(key)
        if limit is not None and actual > limit:
            message = f"{label} {actual:.2f} exceeds configured budget {limit}."
            budget_warnings.append({"code": "BUDGET_EXCEEDED", "metric": key, "actual": actual, "limit": limit, "message": message})
            issue(issues, "warning", "BUDGET_EXCEEDED", message)

    external_bytes = sum(r.get("bytes", 0) for r in resources if isinstance(r.get("bytes"), int))
    summary = {
        "nodes": len(arrays["nodes"]), "meshes": len(arrays["meshes"]),
        "primitives": total_primitives, "vertices_estimated": total_vertices,
        "triangles_estimated": total_triangles, "accessors": len(arrays["accessors"]),
        "accessor_elements_total": accessor_total, "materials": len(arrays["materials"]),
        "textures": len(arrays["textures"]), "images": len(arrays["images"]),
        "texture_slots": texture_slots, "texture_bytes_known": texture_bytes,
        "external_resource_bytes_known": external_bytes,
        "animations": len(arrays["animations"]), "animation_channels": total_channels,
        "skins": len(arrays["skins"]), "max_joints_per_skin": max_joints,
    }
    return {
        "file": str(path), "format": "glb" if path.suffix.lower() == ".glb" else "gltf",
        "asset_version": asset_meta.get("version"), "generator": asset_meta.get("generator"),
        "summary": summary, "meshes": mesh_details, "materials": material_details,
        "animations": animation_details, "texture_dimensions": texture_dimensions_list,
        "resources": resources, "budget_warnings": budget_warnings, "issues": issues,
    }


def markdown_report(report: dict[str, Any]) -> str:
    lines = ["# IGS 3D Asset Audit", "", f"**Scanned files:** {report['files_scanned']}  ",
             f"**Errors:** {report['errors']}  ", f"**Warnings:** {report['warnings']}", ""]
    for asset in report["assets"]:
        lines += [f"## {Path(asset['file']).name}", ""]
        summary = asset.get("summary", {})
        if summary:
            lines += ["| Metric | Value |", "|---|---:|"]
            labels = {
                "nodes": "Nodes", "meshes": "Meshes", "primitives": "Primitives",
                "vertices_estimated": "Estimated vertices (summed per primitive)",
                "triangles_estimated": "Estimated triangles", "materials": "Materials",
                "textures": "Textures", "images": "Images", "texture_slots": "Material texture slots",
                "texture_bytes_known": "Known image bytes", "animations": "Animation clips",
                "animation_channels": "Animation channels", "skins": "Skins",
                "max_joints_per_skin": "Largest skin joint count",
            }
            for key, label in labels.items():
                if key in summary:
                    lines.append(f"| {label} | {summary[key]} |")
            lines.append("")
        if asset.get("meshes"):
            lines += ["### Meshes", "", "| Mesh | Primitives | Vertices | Triangles |", "|---|---:|---:|---:|"]
            for mesh in asset["meshes"]:
                lines.append(f"| {mesh['name']} | {mesh['primitives']} | {mesh['vertices']} | {mesh['triangles']} |")
            lines.append("")
        if asset.get("animations"):
            lines += ["### Animations", ""]
            for animation in asset["animations"]:
                lines.append(f"- **{animation['name']}** — {animation['channels']} channel(s), targets: {animation['target_paths']}")
            lines.append("")
        if asset.get("issues"):
            lines += ["### Findings", ""]
            for item in asset["issues"]:
                lines.append(f"- **{item['severity'].upper()} / {item['code']}** — {item['message']}")
            lines.append("")
    lines += ["## Interpretation limits", "",
               "- Triangle totals are structural estimates from accessor counts and primitive modes; they do not validate the actual rendered shape.",
               "- Texture byte totals include only image resources whose sizes can be determined. Embedded buffer-view images and remote resources may be unknown.",
               "- This is not a renderer, semantic visual review, shader-cost estimator, or real-device GPU benchmark.",
               "- Set budgets for the actual target device and scene; no single triangle or texture limit guarantees smooth performance.", ""]
    return "\n".join(lines)


def main() -> int:
    parser = argparse.ArgumentParser(description="Inspect GLB/glTF structure, resources, meshes, skins, and animation clips.")
    parser.add_argument("--input", required=True, help="A .glb/.gltf file or directory to scan recursively.")
    parser.add_argument("--output", help="Write JSON report to this path.")
    parser.add_argument("--markdown", help="Also write a Markdown report to this path.")
    parser.add_argument("--max-triangles", type=int, help="Warn when estimated triangles per asset exceed this value.")
    parser.add_argument("--max-texture-mb", type=float, help="Warn when known image bytes per asset exceed this MiB budget.")
    parser.add_argument("--max-joints", type=int, help="Warn when the largest skin in an asset exceeds this joint count.")
    parser.add_argument("--exclude-dir", action="append", default=[".git", "node_modules", ".venv", "venv", "dist", "build"], help="Directory name to skip while scanning a folder; may be repeated.")
    parser.add_argument("--fail-on-warnings", action="store_true", help="Return exit code 1 when any warning is reported.")
    args = parser.parse_args()
    root = Path(args.input)
    if not root.exists():
        print(f"Input does not exist: {root}", file=sys.stderr)
        return 2
    budgets = {"max_triangles": args.max_triangles, "max_texture_mb": args.max_texture_mb, "max_joints": args.max_joints}
    files = [root] if root.is_file() and root.suffix.lower() in SUPPORTED else (
        sorted(p for p in root.rglob("*") if p.is_file() and p.suffix.lower() in SUPPORTED and not any(part in set(args.exclude_dir) for part in p.relative_to(root).parts[:-1])) if root.is_dir() else []
    )
    assets = [inspect_asset(path, budgets) for path in files]
    errors = sum(1 for asset in assets for item in asset.get("issues", []) if item["severity"] == "error")
    warnings = sum(1 for asset in assets for item in asset.get("issues", []) if item["severity"] == "warning")
    report = {
        "tool": "ILIYA GAME STUDIO Asset Auditor", "tool_version": "1.0.0",
        "files_scanned": len(assets), "errors": errors, "warnings": warnings,
        "budgets": {key: value for key, value in budgets.items() if value is not None},
        "assets": assets,
    }
    rendered = json.dumps(report, indent=2, ensure_ascii=False)
    if args.output:
        output_path = Path(args.output)
        output_path.parent.mkdir(parents=True, exist_ok=True)
        output_path.write_text(rendered + "\n", encoding="utf-8")
    else:
        print(rendered)
    if args.markdown:
        markdown_path = Path(args.markdown)
        markdown_path.parent.mkdir(parents=True, exist_ok=True)
        markdown_path.write_text(markdown_report(report), encoding="utf-8")
    print(f"Scanned {len(assets)} asset(s): {errors} error(s), {warnings} warning(s).", file=sys.stderr)
    if errors or (args.fail_on_warnings and warnings):
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
