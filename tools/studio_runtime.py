#!/usr/bin/env python3
"""Provider-neutral role router, task board, and multi-engine QA entry point."""
from __future__ import annotations
import argparse, json, re, subprocess, sys
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
REGISTRY = ROOT / "studio/agents.registry.json"
SKILLS = ROOT / "studio/skills.catalog.json"
ENGINES = ROOT / "studio/engine-adapters.json"

def load(path):
    return json.loads(path.read_text(encoding="utf-8"))

def detect_engine(project: Path):
    found=[]
    if (project/"project.godot").is_file(): found.append("godot")
    if (project/"ProjectSettings/ProjectVersion.txt").is_file() and (project/"Assets").is_dir(): found.append("unity")
    if any(project.glob("*.uproject")): found.append("unreal")
    if (project/"index.html").is_file() or (project/"package.json").is_file(): found.append("web")
    return found

def route_task(description, engine=None, limit=6):
    registry=load(REGISTRY)["roles"]
    words=set(re.findall(r"[a-z0-9]+", description.lower()))
    ranked=[]
    for role in registry:
        if engine and engine not in role["engines"]: continue
        hits=words.intersection(role["triggers"])
        # Domain and id tokens provide deterministic, explainable routing.
        score=len(hits)*3
        if role["id"].replace("-"," ") in description.lower(): score+=5
        if score: ranked.append((score,role["id"],role,hits))
    ranked.sort(key=lambda x:(-x[0],x[1]))
    selected=ranked[:limit]
    if not selected:
        fallback=next(r for r in registry if r["id"]=="producer")
        selected=[(0,fallback["id"],fallback,set())]
    return [{"role_id":r["id"],"name":r["name"],"score":s,"matched_terms":sorted(h),"mission":r["mission"]} for s,_,r,h in selected]

def task_file(project): return project/".igs"/"tasks.json"

def read_tasks(project):
    p=task_file(project)
    if not p.exists(): return []
    data=json.loads(p.read_text(encoding="utf-8"))
    if not isinstance(data,list): raise ValueError("tasks.json must contain a JSON array")
    return data

def write_tasks(project,tasks):
    p=task_file(project); p.parent.mkdir(parents=True,exist_ok=True)
    tmp=p.with_suffix(".tmp"); tmp.write_text(json.dumps(tasks,indent=2)+"\n",encoding="utf-8"); tmp.replace(p)

def add_task(project,title,description,priority):
    tasks=read_tasks(project)
    next_id=max([int(t["id"].split("-")[-1]) for t in tasks]+[0])+1
    task={"id":f"IGS-{next_id:04d}","title":title,"description":description,"priority":priority,"status":"todo","created_at":datetime.now(timezone.utc).isoformat(),"assigned_roles":[x["role_id"] for x in route_task(description)[:3]],"depends_on":[]}
    tasks.append(task); write_tasks(project,tasks); return task

def html_audit(project):
    findings=[]
    html=list(project.rglob("*.html"))
    for file in html:
        if any(part in {".git","node_modules","dist","build"} for part in file.parts): continue
        content=file.read_text(encoding="utf-8",errors="replace")
        for attr,raw in re.findall(r'\b(src|href)\s*=\s*["\']([^"\']+)["\']',content,re.I):
            if raw.startswith(("http://","https://","data:","#","mailto:","tel:","javascript:")): continue
            target=(file.parent/raw.split("?",1)[0].split("#",1)[0]).resolve()
            try: target.relative_to(project.resolve())
            except ValueError:
                findings.append({"level":"error","code":"WEB_PATH_ESCAPE","path":str(file.relative_to(project)),"message":raw+" escapes project root"}); continue
            if raw and not target.exists():
                findings.append({"level":"error","code":"WEB_ASSET_MISSING","path":str(file.relative_to(project)),"message":"Missing local reference: "+raw})
    return {"html_files":len(html),"findings":findings}

def run_qa(project:Path, engine=None):
    project=project.resolve()
    if not project.is_dir(): raise ValueError(f"Project directory not found: {project}")
    detected=detect_engine(project)
    if engine and engine not in detected: raise ValueError(f"Requested engine '{engine}' not detected. Detected: {detected or 'none'}")
    selected=engine or (detected[0] if len(detected)==1 else None)
    report={"schema_version":1,"project":str(project),"detected_engines":detected,"selected_engine":selected,"checks":[],"limitations":[]}
    if not selected:
        report["limitations"].append("Engine is ambiguous or unknown; specify --engine. No engine-specific tests were run.")
        return report
    if selected=="web":
        result=html_audit(project)
        report["checks"].append({"name":"local-html-reference-audit","status":"passed" if not result["findings"] else "failed","details":result})
        js_files=[p for p in project.rglob("*.js") if not any(x in {".git","node_modules","dist","build"} for x in p.parts)]
        node=__import__("shutil").which("node")
        if node:
            failures=[]
            for p in js_files:
                proc=subprocess.run([node,"--check",str(p)],capture_output=True,text=True)
                if proc.returncode: failures.append({"file":str(p.relative_to(project)),"stderr":proc.stderr[-2000:]})
            report["checks"].append({"name":"javascript-syntax","status":"failed" if failures else "passed","files_checked":len(js_files),"failures":failures})
        else: report["limitations"].append("Node.js unavailable; JavaScript syntax check skipped.")
        report["limitations"].append("Browser interaction, visual correctness, audio, and real-device performance require Playwright/browser/device runs.")
    elif selected in ("godot","unity"):
        script=ROOT/"tools/engine_audit.py"
        proc=subprocess.run([sys.executable,str(script),"--project",str(project),"--engine",selected,"--format","json"],capture_output=True,text=True)
        report["checks"].append({"name":selected+"-static-audit","status":"passed" if proc.returncode==0 else "failed","returncode":proc.returncode,"stdout":proc.stdout[-12000:],"stderr":proc.stderr[-4000:]})
        report["limitations"].append("Native engine runtime/build tests are not claimed unless the engine executable and corresponding CI job are run.")
    elif selected=="unreal":
        projects=list(project.glob("*.uproject"))
        errors=[]
        for p in projects:
            try:
                data=json.loads(p.read_text(encoding="utf-8"))
                if not isinstance(data,dict): raise ValueError("uproject root must be an object")
            except Exception as exc: errors.append({"file":p.name,"error":str(exc)})
        source_dirs=[p.name for p in (project/"Source",project/"Content").iterdir()] if (project/"Source").exists() else []
        report["checks"].append({"name":"unreal-descriptor-structure","status":"failed" if errors else "passed","uproject_files":[p.name for p in projects],"source_or_content_dirs":source_dirs,"errors":errors})
        report["limitations"].append("Unreal Editor/AutomationTool build and gameplay tests require a compatible Unreal installation; not run by this static adapter.")
    report["summary"]={"passed":sum(c["status"]=="passed" for c in report["checks"]),"failed":sum(c["status"]=="failed" for c in report["checks"]),"limitations":len(report["limitations"])}
    return report

def main():
    parser=argparse.ArgumentParser(description="ILIYA GAME STUDIO task router, task board and QA")
    sub=parser.add_subparsers(dest="command",required=True)
    r=sub.add_parser("route"); r.add_argument("description"); r.add_argument("--engine",choices=["web","godot","unity","unreal"]); r.add_argument("--limit",type=int,default=6); r.add_argument("--explain",action="store_true"); r.add_argument("--output")
    t=sub.add_parser("task"); ts=t.add_subparsers(dest="action",required=True)
    ta=ts.add_parser("add"); ta.add_argument("title"); ta.add_argument("--description",default=""); ta.add_argument("--priority",choices=["low","medium","high","critical"],default="medium"); ta.add_argument("--project",default=".")
    tl=ts.add_parser("list"); tl.add_argument("--project",default=".")
    tu=ts.add_parser("update"); tu.add_argument("task_id"); tu.add_argument("--status",choices=["todo","in_progress","blocked","done"]); tu.add_argument("--project",default=".")
    q=sub.add_parser("qa"); q.add_argument("--project",default="."); q.add_argument("--engine",choices=["web","godot","unity","unreal"]); q.add_argument("--output")
    args=parser.parse_args()
    try:
        if args.command=="route":
            if not 1<=args.limit<=49: raise ValueError("--limit must be between 1 and 49")
            result={"engine":args.engine,"roles":route_task(args.description,args.engine,args.limit)}
            if not args.explain:
                for role in result["roles"]: role.pop("matched_terms",None); role.pop("score",None)
        elif args.command=="task":
            project=Path(args.project).resolve()
            if args.action=="add": result=add_task(project,args.title,args.description,args.priority)
            else:
                tasks=read_tasks(project)
                if args.action=="update":
                    matches=[x for x in tasks if x["id"]==args.task_id]
                    if not matches: raise ValueError("Unknown task id: "+args.task_id)
                    if args.status: matches[0]["status"]=args.status
                    write_tasks(project,tasks)
                result=tasks
        else: result=run_qa(Path(args.project),args.engine)
        rendered=json.dumps(result,indent=2,ensure_ascii=False)
        if getattr(args,"output",None):
            dest=Path(args.output); dest.parent.mkdir(parents=True,exist_ok=True); dest.write_text(rendered+"\n",encoding="utf-8")
        print(rendered)
        if args.command=="qa" and result.get("summary",{}).get("failed",0): return 1
        return 0
    except (OSError,ValueError,json.JSONDecodeError) as exc:
        print("IGS error: "+str(exc),file=sys.stderr); return 2

if __name__=="__main__": raise SystemExit(main())
