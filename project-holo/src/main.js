import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { TransformControls } from "three/addons/controls/TransformControls.js";
import { STLExporter } from "three/addons/exporters/STLExporter.js";
import { wrap } from "comlink";
import CADWorker from "./cad.worker.js?worker";
import { createObject,updateTransform,getObjectDimensions,serializeScene,deserializeScene } from "./scene-model.js";
import { classifyHandGesture, smoothHandPoint } from "./hand-gestures.js";
import { getHandCalibrationMetrics, createGestureCalibration } from "./gesture-calibration.js";
import { getHandSpan, getTwoHandZoomFactor, classifyTwoHandMode } from "./hand-interaction.js";
import { getHandSkeletonSegments, mapHandPointToViewport } from "./hand-visuals.js";
import { createFeature,serializeCADDocument,deserializeCADDocument } from "./cad-model.js";
import { serializeCADScene, deserializeCADScene } from "./cad-scene.js";
import { compileCodeblocks, inspectCodeblockStructure } from "./codeblocks-model.js";

const cad=wrap(new CADWorker()),cadFeatures=[];
let cadBody=null,selectedId=null,dirty=false,cadSceneState=null,cadSelectedGroup=null;
const viewport=document.querySelector("#viewport"),scene=new THREE.Scene();
scene.background=new THREE.Color("#07131e");
const camera=new THREE.PerspectiveCamera(45,1,.1,1000);camera.position.set(8,7,10);
const renderer=new THREE.WebGLRenderer({antialias:true,alpha:false});
renderer.setPixelRatio(Math.min(devicePixelRatio,2));renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.15;viewport.appendChild(renderer.domElement);
const controls=new OrbitControls(camera,renderer.domElement);controls.enableDamping=true;controls.dampingFactor=.06;controls.minDistance=2.5;controls.maxDistance=32;controls.target.set(0,.6,0);
scene.add(new THREE.HemisphereLight(0xb9f3ff,0x142337,2.7));
const key=new THREE.DirectionalLight(0xd7f7ff,3.6);key.position.set(5,9,6);key.castShadow=true;key.shadow.mapSize.set(1024,1024);scene.add(key);
const rim=new THREE.PointLight(0x25ffd0,24,22);rim.position.set(-5,4,-4);scene.add(rim);
const fill=new THREE.PointLight(0x268bff,16,24);fill.position.set(4,2,-5);scene.add(fill);
const grid=new THREE.GridHelper(24,48,0x42c7df,0x1c5268);grid.position.y=-.015;grid.material.transparent=true;grid.material.opacity=.52;scene.add(grid);
const axes=new THREE.AxesHelper(2.2);axes.position.set(-4.8,0,-4.8);scene.add(axes);
const cadGroup=new THREE.Group();cadGroup.scale.setScalar(.05);scene.add(cadGroup);
const objects=[],meshes=new Map(),edgeMaterials=new Map(),raycaster=new THREE.Raycaster(),pointer=new THREE.Vector2();
const geometries={box:()=>new THREE.BoxGeometry(1,1,1),sphere:()=>new THREE.SphereGeometry(.65,32,24),cylinder:()=>new THREE.CylinderGeometry(.55,.55,1.2,32),cone:()=>new THREE.ConeGeometry(.65,1.3,32),torus:()=>new THREE.TorusGeometry(.55,.18,16,48)};
const rig=new TransformControls(camera,renderer.domElement);rig.setSize(.82);scene.add(rig.getHelper());
rig.addEventListener("dragging-changed",e=>controls.enabled=!e.value);
rig.addEventListener("objectChange",()=>{
  if(!selectedId)return;const o=objects.find(v=>v.id===selectedId),m=meshes.get(selectedId);if(!o||!m)return;
  o.transform.position=m.position.toArray();o.transform.rotation=m.rotation.toArray().slice(0,3).map(v=>Number(THREE.MathUtils.radToDeg(v).toFixed(2)));o.transform.scale=m.scale.toArray();
  const d=getObjectDimensions(o);document.querySelectorAll(".dimension-readout span").forEach((el,i)=>{if(d[i]!=null)el.lastChild.textContent=d[i].toFixed(2);});dirty=true;syncScene();
});
function material(color){return new THREE.MeshPhysicalMaterial({color,metalness:.34,roughness:.2,clearcoat:.9,clearcoatRoughness:.12,emissive:new THREE.Color(color).multiplyScalar(.16),emissiveIntensity:.65});}
function makeMesh(o){
  const g=geometries[o.type](),m=new THREE.Mesh(g,material(o.material?.color||"#35e0c1"));m.userData.objectId=o.id;m.castShadow=true;m.receiveShadow=true;
  m.position.set(...o.transform.position);m.rotation.set(...o.transform.rotation.map(v=>THREE.MathUtils.degToRad(v)));m.scale.set(...o.transform.scale);
  const edges=new THREE.LineSegments(new THREE.EdgesGeometry(g,22),new THREE.LineBasicMaterial({color:0x9bf7ff,transparent:true,opacity:.48}));
  m.add(edges);edgeMaterials.set(o.id,edges.material);scene.add(m);meshes.set(o.id,m);return m;
}
function syncScene(){
  document.querySelector("#objectCount").textContent=String(objects.length).padStart(2,"0");
  document.querySelector("#footerState").textContent=objects.length+" COMPONENTS · "+(dirty?"UNSAVED":"SAVED");
  document.querySelector("#emptyState").style.display=objects.length||cadBody?"none":"grid";
  const list=document.querySelector("#sceneList");list.innerHTML="";
  if(!objects.length){list.innerHTML='<p class="muted">No quick primitives instantiated.</p>';return;}
  objects.forEach(o=>{const b=document.createElement("button");b.className="scene-row"+(o.id===selectedId?" selected":"");b.innerHTML='<span class="dot"></span><span class="obj-name"></span><span>›</span>';b.querySelector(".obj-name").textContent=o.name;b.addEventListener("click",()=>select(o.id));list.append(b);});
}
function markDirty(){dirty=true;syncScene();}
function toast(message){const el=document.querySelector("#toast");el.textContent=message;el.classList.add("show");clearTimeout(toast.timer);toast.timer=setTimeout(()=>el.classList.remove("show"),1800);}
function addObject(type){
  const names={box:"Cube",sphere:"Sphere",cylinder:"Cylinder",cone:"Cone",torus:"Torus"},n=objects.filter(o=>o.type===type).length+1;
  const o=createObject(names[type]+" "+n,type,Date.now());o.transform.position=[(objects.length%3-1)*1.7,.7,Math.floor(objects.length/3)*1.7];
  objects.push(o);makeMesh(o);select(o.id);markDirty();
}
function select(id){
  if(cadSelectedGroup){const mesh=cadSelectedGroup.children.find(child=>child.isMesh);if(mesh?.material?.emissive)mesh.material.emissive.set(0x063c50);cadSelectedGroup=null;}
  selectedId=id;const o=objects.find(v=>v.id===id);if(o)rig.attach(meshes.get(id));else rig.detach();
  edgeMaterials.forEach((m,k)=>{m.opacity=k===id?.98:.48;m.color.set(k===id?0xc7fdff:0x70eaff);});syncScene();renderInspector(o);
}
function selectCADGroup(group){
  if(cadSelectedGroup){const previous=cadSelectedGroup.children.find(child=>child.isMesh);if(previous?.material?.emissive)previous.material.emissive.set(0x063c50);}
  cadSelectedGroup=group;selectedId=null;rig.detach();
  const solid=group.children.find(child=>child.isMesh);if(solid?.material?.emissive)solid.material.emissive.set(0x28a9b8);
  const ids=group.userData.objectIds||[];
  if(cadSceneState)cadSceneState.selection=[...ids];
  syncScene();
  const label=group.name||ids.join(", ")||"CAD object";
  document.querySelector("#cadStatus").textContent="VIEWPORT SELECTION · "+label+" · "+ids.length+" OBJECT"+(ids.length===1?"":"S");
  renderInspector(null);
}
function renderInspector(o){
  const root=document.querySelector("#inspector");root.innerHTML="";
  if(!o){root.innerHTML='<p class="muted">Select a quick primitive to inspect its transform. Parametric CAD features appear in Feature History.</p>';return;}
  const name=document.createElement("div");name.className="field";name.innerHTML='<label>COMPONENT DESIGNATION</label><input type="text" maxlength="36">';name.querySelector("input").value=o.name;root.append(name);
  name.querySelector("input").addEventListener("change",e=>{o.name=e.target.value.trim()||"Unnamed";markDirty();});
  const dims=getObjectDimensions(o),d=document.createElement("div");d.className="field";d.innerHTML='<label>APPROX. DIMENSIONS · SCENE UNITS</label><div class="dimension-readout"><span><small>WIDTH X</small>'+dims[0].toFixed(2)+'</span><span><small>HEIGHT Y</small>'+dims[1].toFixed(2)+'</span><span><small>DEPTH Z</small>'+dims[2].toFixed(2)+'</span></div>';root.append(d);
  [["position","POSITION"],["rotation","ROTATION · DEG"],["scale","SCALE"]].forEach(([prop,label])=>{
    const wrap=document.createElement("div");wrap.className="field";const title=document.createElement("label");title.textContent=label;wrap.append(title);
    const row=document.createElement("div");row.className="triple";
    ["X","Y","Z"].forEach((axis,i)=>{const input=document.createElement("input");input.type="number";input.step=prop==="rotation"?"5":".1";input.value=Number(o.transform[prop][i].toFixed(2));input.setAttribute("aria-label",label+" "+axis);input.addEventListener("change",()=>{const values=[...o.transform[prop]];values[i]=Number(input.value);try{Object.assign(o,updateTransform(o,prop,values));applyTransform(o);markDirty();}catch(err){toast(err.message);input.value=o.transform[prop][i];}});row.append(input);});wrap.append(row);root.append(wrap);
  });
  const del=document.createElement("button");del.className="danger";del.style.width="100%";del.textContent="REMOVE COMPONENT";del.addEventListener("click",()=>deleteObject(o.id));root.append(del);
}
function applyTransform(o){const m=meshes.get(o.id);m.position.set(...o.transform.position);m.rotation.set(...o.transform.rotation.map(v=>THREE.MathUtils.degToRad(v)));m.scale.set(...o.transform.scale);if(selectedId===o.id)renderInspector(o);}
function deleteObject(id){
  const i=objects.findIndex(o=>o.id===id);if(i<0)return;if(selectedId===id)rig.detach();objects.splice(i,1);
  const m=meshes.get(id);scene.remove(m);m.geometry.dispose();m.material.dispose();m.children.forEach(c=>c.geometry?.dispose());edgeMaterials.get(id)?.dispose();edgeMaterials.delete(id);meshes.delete(id);selectedId=null;renderInspector(null);markDirty();
}
renderer.domElement.addEventListener("pointerdown",e=>{
  const rect=renderer.domElement.getBoundingClientRect();
  pointer.x=((e.clientX-rect.left)/rect.width)*2-1;
  pointer.y=-((e.clientY-rect.top)/rect.height)*2+1;
  raycaster.setFromCamera(pointer,camera);
  const targets=[...meshes.values(),...(cadBody?[cadBody]:[])];
  const hits=raycaster.intersectObjects(targets,true);
  if(!hits.length)return;
  let node=hits[0].object;
  while(node&&node!==scene&&!node.userData.objectId&&!node.userData.objectIds)node=node.parent;
  if(node?.userData.objectId)select(node.userData.objectId);
  else if(node?.userData.objectIds)selectCADGroup(node);
});
function resize(){const w=viewport.clientWidth,h=viewport.clientHeight;camera.aspect=w/h;camera.updateProjectionMatrix();renderer.setSize(w,h,false);}
new ResizeObserver(resize).observe(viewport);resize();
function animate(){requestAnimationFrame(animate);controls.update();renderer.render(scene,camera);}animate();
function fitView(){
  if(!meshes.size&&!cadBody){camera.position.set(8,7,10);controls.target.set(0,.6,0);controls.update();return;}
  const bounds=new THREE.Box3();meshes.forEach(m=>bounds.expandByObject(m));if(cadBody)bounds.expandByObject(cadGroup);
  const center=bounds.getCenter(new THREE.Vector3()),size=bounds.getSize(new THREE.Vector3()),distance=Math.max(size.x,size.y,size.z)*2.2+2;
  camera.position.copy(center).add(new THREE.Vector3(distance*.85,distance*.7,distance));controls.target.copy(center);controls.update();
}
document.querySelector("#viewBtn").addEventListener("click",fitView);
document.querySelectorAll("[data-mode]").forEach(b=>b.addEventListener("click",()=>{rig.setMode(b.dataset.mode);document.querySelectorAll("[data-mode]").forEach(x=>x.classList.toggle("active",x===b));toast(b.dataset.mode.toUpperCase()+" MODE");}));
function loadDemoAssembly(){
  if(objects.length&&!confirm("Add the holographic assembly to the current scene?"))return;
  [["Reactor Core","sphere",[0,1.05,0],[1.05,1.05,1.05],"#32dfff"],["Containment Ring","torus",[0,1.05,0],[1.55,1.55,1.55],"#55ffd0"],["Power Cell A","cylinder",[-2.05,.75,0],[.65,1.5,.65],"#ffb45e"],["Power Cell B","cylinder",[2.05,.75,0],[.65,1.5,.65],"#ffb45e"],["Base Platform","box",[0,.12,0],[4.8,.24,2.4],"#397caa"]].forEach(([name,type,pos,scale,color])=>{
    const o=createObject(name,type,Date.now()+Math.floor(Math.random()*100000));o.transform.position=pos;o.transform.scale=scale;o.material.color=color;objects.push(o);makeMesh(o);
  });select(objects[0].id);markDirty();fitView();toast("HOLOGRAPHIC ASSEMBLY LOADED");
}
document.querySelector("#demoBtn").addEventListener("click",loadDemoAssembly);
document.querySelectorAll("[data-add]").forEach(b=>b.addEventListener("click",()=>addObject(b.dataset.add)));
document.querySelector("#clearBtn").addEventListener("click",()=>{if(!objects.length)return;if(confirm("Clear quick primitives from the viewport?"))[...objects].forEach(o=>deleteObject(o.id));});
document.querySelector("#saveBtn").addEventListener("click",()=>{localStorage.setItem("project-holo-scene",serializeScene(objects));dirty=false;syncScene();toast("Scene saved");});
function downloadBlob(blob,name){const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1500);}
function downloadScene(){downloadBlob(new Blob([serializeScene(objects)],{type:"application/json"}),"holo-scene.json");}
document.querySelector("#exportBtn").addEventListener("click",downloadScene);
document.querySelector("#importBtn").addEventListener("click",()=>document.querySelector("#fileInput").click());
document.querySelector("#fileInput").addEventListener("change",async e=>{const f=e.target.files[0];if(!f)return;try{const incoming=deserializeScene(await f.text());[...objects].forEach(o=>deleteObject(o.id));objects.push(...incoming);objects.forEach(makeMesh);syncScene();}catch(err){toast(err.message);}e.target.value="";});
document.querySelector("#addMobile").addEventListener("click",()=>addObject(["box","sphere","cylinder","cone","torus"][objects.length%5]));
document.querySelector("#inspectMobile").addEventListener("click",()=>toast(selectedId?"Use the inspector panel on a wider screen":"Select a component first"));

const cadStatus=document.querySelector("#cadStatus"),cadHistory=document.querySelector("#cadHistory"),cadCount=document.querySelector("#cadFeatureCount"),cadProfile=document.querySelector("#cadProfile");
function num(id,fallback){const n=Number(document.querySelector("#"+id).value);return Number.isFinite(n)?n:fallback;}
function readProfile(){const p=cadProfile.value,common={height:num("cadHeight",8),x:num("cadX",0),y:num("cadY",0),z:num("cadZ",0)};return p==="circle"?{...common,profile:p,diameter:num("cadDiameter",8)}:{...common,profile:p,width:num("cadWidth",60),depth:num("cadDepth",40)};}
function status(s){cadStatus.textContent=s;}
function updateProfile(){const c=cadProfile.value==="circle";document.querySelector("#cadWidthWrap").style.display=c?"none":"block";document.querySelector("#cadDepthWrap").style.display=c?"none":"block";document.querySelector("#cadDiameterWrap").style.display=c?"block":"none";}
cadProfile.addEventListener("change",updateProfile);
function renderHistory(){
  cadCount.textContent=String(cadFeatures.length).padStart(2,"0");cadHistory.innerHTML="";
  if(!cadFeatures.length){cadHistory.innerHTML='<p class="muted">No CAD features yet. Start with a base extrusion.</p>';return;}
  cadFeatures.forEach((f,i)=>{const row=document.createElement("div");row.className="cad-history-item";const n=document.createElement("b");n.textContent=String(i+1).padStart(2,"0");const name=document.createElement("span");name.textContent=f.name;const type=document.createElement("small");type.className="cad-pill";type.textContent=f.type.toUpperCase();row.append(n,name,type);cadHistory.append(row);});
}
function disposeCAD(){if(!cadBody)return;cadGroup.remove(cadBody);cadBody.traverse(n=>{if(n.geometry)n.geometry.dispose();if(n.material){if(Array.isArray(n.material))n.material.forEach(m=>m.dispose());else n.material.dispose();}});cadBody=null;}
function meshCAD(result){
  const root=new THREE.Group(),items=result.items||[result];
  for(const item of items){
    const g=new THREE.BufferGeometry();g.setAttribute("position",new THREE.Float32BufferAttribute(item.faces.vertices,3));g.setIndex(item.faces.triangles);
    if(item.faces.normals?.length)g.setAttribute("normal",new THREE.Float32BufferAttribute(item.faces.normals,3));else g.computeVertexNormals();g.computeBoundingSphere();
    const isHole=item.mode==="hole";
    const solid=new THREE.Mesh(g,new THREE.MeshPhysicalMaterial({color:item.color||0x8adce8,metalness:.62,roughness:.24,clearcoat:1,emissive:0x063c50,emissiveIntensity:.35,side:THREE.DoubleSide,transparent:isHole,opacity:isHole?.24:1,depthWrite:!isHole,wireframe:isHole}));
    const eg=new THREE.BufferGeometry();eg.setAttribute("position",new THREE.Float32BufferAttribute(item.edges.lines,3));
    const lines=new THREE.LineSegments(eg,new THREE.LineBasicMaterial({color:isHole?0xffb45e:0x75f5ff,transparent:true,opacity:isHole?.35:.88}));
    const group=new THREE.Group();group.name=item.name||item.id||"CAD Object";group.userData.objectIds=item.objectIds||[item.id].filter(Boolean);group.userData.mode=item.mode||"solid";group.add(solid,lines);root.add(group);
  }
  return root;
}
async function rebuildCAD(rollback=false){
  if(!cadFeatures.length){disposeCAD();renderHistory();return true;}
  status("SOLVING SOLID GEOMETRY · OPEN CASCADE WASM…");
  ["cadExtrude","cadBoss","cadCut","cadFillet","cadChamfer"].forEach(id=>document.querySelector("#"+id).disabled=true);
  try{const result=await cad.meshCAD(cadFeatures);const next=meshCAD(result);disposeCAD();cadBody=next;cadGroup.add(cadBody);renderHistory();status("KERNEL SOLVED · "+result.bounds.width.toFixed(2)+" × "+result.bounds.height.toFixed(2)+" × "+result.bounds.depth.toFixed(2)+" mm · "+cadFeatures.length+" FEATURES");dirty=true;syncScene();fitView();return true;}
  catch(err){if(rollback)cadFeatures.pop();status("FEATURE FAILED · "+(err?.message||"Geometry could not be solved"));renderHistory();return false;}
  finally{["cadExtrude","cadBoss","cadCut","cadFillet","cadChamfer"].forEach(id=>document.querySelector("#"+id).disabled=false);}
}
async function addFeature(type){
  const v=readProfile();
  if(type==="extrude"&&cadFeatures.length){toast("A base extrusion already exists. Use ADD BOSS.");return;}
  if(type!=="extrude"&&!cadFeatures.length){toast("Create a base extrusion first.");return;}
  if(type==="cut"&&v.profile!=="circle"){v.profile="circle";v.diameter=num("cadDiameter",8);v.height=Math.max(v.height,(cadFeatures[0]?.height||8)+2);v.z=-1;}
  if(type==="fillet"||type==="chamfer"){v.radius=num("cadRadius",1.5);["profile","width","depth","diameter","height","x","y","z"].forEach(k=>delete v[k]);}
  cadSceneState=null;cadFeatures.push(createFeature(type,v));renderHistory();await rebuildCAD(true);
}
document.querySelector("#cadExtrude").addEventListener("click",()=>addFeature("extrude"));
document.querySelector("#cadBoss").addEventListener("click",()=>{const v=readProfile();if(v.z===0){v.z=cadFeatures[0]?.height||8;document.querySelector("#cadZ").value=v.z;}addFeature("boss");});
document.querySelector("#cadCut").addEventListener("click",()=>addFeature("cut"));
document.querySelector("#cadFillet").addEventListener("click",()=>addFeature("fillet"));
document.querySelector("#cadChamfer").addEventListener("click",()=>addFeature("chamfer"));
document.querySelector("#cadUndo").addEventListener("click",async()=>{if(!cadFeatures.length)return;cadSceneState=null;cadFeatures.pop();if(!cadFeatures.length){disposeCAD();renderHistory();status("FEATURE HISTORY CLEARED");return;}await rebuildCAD();});
document.querySelector("#cadSave").addEventListener("click",()=>{if(!cadFeatures.length){toast("No CAD model to save");return;}if(cadSceneState)localStorage.setItem("project-holo-cad-scene",serializeCADScene(cadSceneState));else localStorage.setItem("project-holo-cad",serializeCADDocument(cadFeatures));status("CAD MODEL SAVED IN THIS BROWSER");toast("CAD model saved");});
document.querySelector("#cadStep").addEventListener("click",async()=>{if(!cadFeatures.length){toast("Create a CAD solid first");return;}try{status("WRITING STEP B-REP…");downloadBlob(cadSceneState?await cad.exportSceneSTEP(cadSceneState):await cad.exportSTEP(cadFeatures),"project-holo-model.step");status("STEP B-REP EXPORTED · READY FOR A CAD APPLICATION");}catch(e){status("STEP EXPORT FAILED · "+e.message);}});
document.querySelector("#cadStl").addEventListener("click",async()=>{if(!cadFeatures.length){toast("Create a CAD solid first");return;}try{downloadBlob(cadSceneState?await cad.exportSceneSTL(cadSceneState):await cad.exportSTL(cadFeatures),"project-holo-model.stl");status("MESH EXPORTED AS STL");}catch(e){status("STL EXPORT FAILED · "+e.message);}});
document.querySelector("#stlBtn").addEventListener("click",async()=>{if(cadFeatures.length){try{downloadBlob(cadSceneState?await cad.exportSceneSTL(cadSceneState):await cad.exportSTL(cadFeatures),"project-holo-model.stl");return;}catch(e){toast("STL export failed: "+e.message);return;}}if(!objects.length){toast("Add a solid before exporting STL");return;}const root=new THREE.Group();const selected=selectedId?[meshes.get(selectedId)]:[...meshes.values()];selected.forEach(m=>root.add(m.clone()));root.updateMatrixWorld(true);downloadBlob(new STLExporter().parse(root,{binary:true}),selectedId?"holo-component.stl":"holo-assembly.stl");});
try{const savedScene=localStorage.getItem("project-holo-cad-scene");if(savedScene){cadSceneState=deserializeCADScene(savedScene);cadFeatures.push(...cadSceneState.objects.flatMap(object=>object.features));renderHistory();cad.meshScene(cadSceneState).then(result=>{disposeCAD();cadBody=meshCAD(result);cadGroup.add(cadBody);fitView();}).catch(e=>status("SAVED CAD SCENE COULD NOT SOLVE · "+e.message));}else{const saved=localStorage.getItem("project-holo-cad");if(saved){cadFeatures.push(...deserializeCADDocument(saved));renderHistory();rebuildCAD();}}}catch(e){status("SAVED CAD MODEL COULD NOT LOAD · "+e.message);}

const handToggle=document.querySelector("#handToggle"),handStatus=document.querySelector("#handStatus"),handVideo=document.querySelector("#handVideo"),handCursor=document.querySelector("#handCursor"),handHud=document.querySelector("#handHud");
const handOverlay=document.createElement("canvas");
handOverlay.className="hand-skeleton-overlay";
handOverlay.setAttribute("aria-hidden","true");
viewport.appendChild(handOverlay);
const handOverlayContext=handOverlay.getContext("2d");
function drawHandSkeletons(allHands=[]){
  const rect=viewport.getBoundingClientRect(),dpr=Math.min(window.devicePixelRatio||1,2);
  const width=Math.max(1,Math.round(rect.width*dpr)),height=Math.max(1,Math.round(rect.height*dpr));
  if(handOverlay.width!==width||handOverlay.height!==height){handOverlay.width=width;handOverlay.height=height;}
  handOverlay.style.width=rect.width+"px";handOverlay.style.height=rect.height+"px";
  const ctx=handOverlayContext;ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,rect.width,rect.height);
  allHands.forEach((landmarks,handIndex)=>{
    const segments=getHandSkeletonSegments(landmarks);if(!segments.length)return;
    const color=handIndex===0?"#83f7ff":"#b99cff";
    ctx.save();ctx.lineCap="round";ctx.lineJoin="round";ctx.strokeStyle=color;ctx.shadowColor=color;ctx.shadowBlur=12;ctx.lineWidth=2.3;
    for(const segment of segments){const a=mapHandPointToViewport(segment.from,rect.width,rect.height),b=mapHandPointToViewport(segment.to,rect.width,rect.height);ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();}
    landmarks.forEach((point,index)=>{
      const p=mapHandPointToViewport(point,rect.width,rect.height),tip=[4,8,12,16,20].includes(index);
      ctx.beginPath();ctx.arc(p.x,p.y,tip?4.2:2.2,0,Math.PI*2);ctx.fillStyle=tip?"#eaffff":color;ctx.fill();
      if(tip){ctx.beginPath();ctx.arc(p.x,p.y,tip?7:4,0,Math.PI*2);ctx.strokeStyle=color;ctx.lineWidth=1;ctx.stroke();}
    });
    ctx.restore();
  });
}
let handLandmarker=null,cameraStream=null,handActive=false,handFrame=null,wasPinching=false,dragPlane=null,dragOffset=new THREE.Vector3(),lastHandDetection=0,smoothedHandPoint=null,handGesture="open",handMisses=0,handGestureStates=[],previousTwoHandSpan=null,previousOrbitPoint=null;
let gestureCalibration=null,calibrationCapture=null;
try{gestureCalibration=JSON.parse(localStorage.getItem("project-holo-gesture-calibration")||"null");}catch{}
const calibrationStatus=document.querySelector("#calibrationStatus");
function setCalibrationStatus(message){if(calibrationStatus)calibrationStatus.textContent=message;}
function startCalibrationCapture(kind){if(!handActive){setCalibrationStatus("Activate hand tracking first.");return;}calibrationCapture={kind,samples:[]};setCalibrationStatus("Sampling "+kind+" pose · hold steady… 0 / 20");}
function finishCalibrationCapture(){if(!calibrationCapture)return;const {kind,samples}=calibrationCapture;calibrationCapture=null;if(samples.length<10){setCalibrationStatus("Not enough samples. Try again with your hand clearly visible.");return;}if(kind==="pinch")window.holoPinchSamples=samples;else window.holoOpenSamples=samples;const pinch=window.holoPinchSamples||[],open=window.holoOpenSamples||[];setCalibrationStatus(kind.toUpperCase()+" captured · "+samples.length+" samples. "+(pinch.length&&open.length?"Both poses ready — apply calibration.":"Capture the other pose next."));}
document.querySelector("#calibratePinch")?.addEventListener("click",()=>startCalibrationCapture("pinch"));
document.querySelector("#calibrateOpen")?.addEventListener("click",()=>startCalibrationCapture("open"));
document.querySelector("#applyCalibration")?.addEventListener("click",()=>{const profile=createGestureCalibration(window.holoPinchSamples||[],window.holoOpenSamples||[]);if(!profile){setCalibrationStatus("Capture at least 10 samples for both pinch and open palm.");return;}gestureCalibration=profile;localStorage.setItem("project-holo-gesture-calibration",JSON.stringify(profile));setCalibrationStatus("Calibration saved on this device · pinch + open palm tuned.");});
document.querySelector("#resetCalibration")?.addEventListener("click",()=>{gestureCalibration=null;window.holoPinchSamples=[];window.holoOpenSamples=[];localStorage.removeItem("project-holo-gesture-calibration");setCalibrationStatus("Default gesture sensitivity restored.");});
function handStatusText(s){handStatus.textContent=s;}
function handRay(p){pointer.x=(1-p.x)*2-1;pointer.y=-(p.y*2-1);raycaster.setFromCamera(pointer,camera);}
function startDrag(p){handRay(p);const hits=raycaster.intersectObjects([...meshes.values()]);if(!hits.length)return false;const m=hits[0].object;select(m.userData.objectId);dragPlane=new THREE.Plane().setFromNormalAndCoplanarPoint(camera.getWorldDirection(new THREE.Vector3()).normalize(),m.position.clone());const hit=new THREE.Vector3();if(!raycaster.ray.intersectPlane(dragPlane,hit))return false;dragOffset.copy(m.position).sub(hit);controls.enabled=false;return true;}
function moveDrag(p){if(!selectedId||!dragPlane)return;handRay(p);const hit=new THREE.Vector3();if(!raycaster.ray.intersectPlane(dragPlane,hit))return;const m=meshes.get(selectedId),o=objects.find(v=>v.id===selectedId);if(!m||!o)return;m.position.copy(hit.add(dragOffset));o.transform.position=m.position.toArray();markDirty();}
function stopDrag(){dragPlane=null;wasPinching=false;controls.enabled=true;}
async function toggleHand(){
  if(handActive){stopHand();return;}
  if(!navigator.mediaDevices?.getUserMedia){handStatusText("Camera access requires HTTPS or localhost.");return;}
  handToggle.disabled=true;handStatusText("Requesting camera permission…");
  try{
    const vision=await import("https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/+esm");
    const fileset=await vision.FilesetResolver.forVisionTasks("https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm");
    const modelAssetPath="https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";
    const options={baseOptions:{modelAssetPath,delegate:"GPU"},runningMode:"VIDEO",numHands:2,minHandDetectionConfidence:.58,minHandPresenceConfidence:.58,minTrackingConfidence:.58};
    try{handLandmarker=await vision.HandLandmarker.createFromOptions(fileset,options);}
    catch{handLandmarker=await vision.HandLandmarker.createFromOptions(fileset,{...options,baseOptions:{modelAssetPath,delegate:"CPU"}});}
    cameraStream=await navigator.mediaDevices.getUserMedia({video:{facingMode:"user",width:{ideal:960},height:{ideal:720},frameRate:{ideal:30,max:30}},audio:false});handVideo.srcObject=cameraStream;await handVideo.play();handVideo.classList.add("active");handActive=true;smoothedHandPoint=null;handGesture="open";handMisses=0;previousTwoHandSpan=null;previousOrbitPoint=null;handToggle.textContent="DISABLE HAND TRACKING";handStatusText("Active · Pinch thumb + index to grab. Hold steady to move.");handLoop();
  }catch(e){stopHand();handStatusText("Could not start: "+(e.message||"camera unavailable"));}finally{handToggle.disabled=false;}
}
function handLoop(){
  if(!handActive)return;
  const now=performance.now();
  if(handVideo.readyState>=2&&now-lastHandDetection>32){
    lastHandDetection=now;
    const result=handLandmarker.detectForVideo(handVideo,now),allHands=result.landmarks||[],landmarks=allHands[0];
    drawHandSkeletons(allHands);
    if(landmarks){
      handMisses=0;
      if(calibrationCapture){const metrics=getHandCalibrationMetrics(landmarks);if(metrics){calibrationCapture.samples.push(calibrationCapture.kind==="pinch"?metrics.pinchRatio:metrics.extensionRatio);setCalibrationStatus("Sampling "+calibrationCapture.kind+" pose · "+calibrationCapture.samples.length+" / 20");if(calibrationCapture.samples.length>=20)finishCalibrationCapture();}}
      const gestures=allHands.map((hand,index)=>{
        const previous=handGestureStates[index]||"open";
        const next=classifyHandGesture(hand,previous,gestureCalibration).gesture;
        handGestureStates[index]=next==="unknown"?previous:next;
        return {landmarks:hand,gesture:handGestureStates[index]};
      });
      handGesture=gestures[0]?.gesture||"open";
      const mode=classifyTwoHandMode(gestures);
      const index=landmarks[8];
      smoothedHandPoint=smoothHandPoint(smoothedHandPoint,index,.38);
      const rect=viewport.getBoundingClientRect(),point=mapHandPointToViewport(smoothedHandPoint,rect.width,rect.height);
      handCursor.style.left=point.x+"px";handCursor.style.top=point.y+"px";
      handCursor.classList.add("visible");handCursor.classList.toggle("pinching",handGesture==="pinch");
      handHud?.classList.add("active");
      if(mode==="workspace-zoom"){
        if(wasPinching)stopDrag();
        previousOrbitPoint=null;
        const span=getHandSpan(allHands[0],allHands[1]);
        if(span!==null&&previousTwoHandSpan!==null){
          const factor=getTwoHandZoomFactor(previousTwoHandSpan,span);
          const offset=camera.position.clone().sub(controls.target);
          const nextDistance=THREE.MathUtils.clamp(offset.length()*factor,controls.minDistance,controls.maxDistance);
          camera.position.copy(controls.target).add(offset.normalize().multiplyScalar(nextDistance));
        }
        previousTwoHandSpan=span;
        handStatusText("TWO-HAND ZOOM · MOVE BOTH PINCHED HANDS APART / TOGETHER");
      }else if(mode==="workspace-orbit"){
        if(wasPinching)stopDrag();
        previousTwoHandSpan=null;
        if(previousOrbitPoint){
          const dx=(point.x-previousOrbitPoint.x)/Math.max(rect.width,1);
          const dy=(point.y-previousOrbitPoint.y)/Math.max(rect.height,1);
          const offset=camera.position.clone().sub(controls.target);
          const spherical=new THREE.Spherical().setFromVector3(offset);
          spherical.theta-=dx*Math.PI*2.2;
          spherical.phi-=dy*Math.PI*1.5;
          spherical.phi=THREE.MathUtils.clamp(spherical.phi,.08,Math.PI-.08);
          camera.position.copy(controls.target).add(new THREE.Vector3().setFromSpherical(spherical.makeSafe()));
          camera.lookAt(controls.target);
          controls.update();
        }
        previousOrbitPoint={x:point.x,y:point.y};
        handStatusText("OPEN-PALM ORBIT · MOVE YOUR HAND TO ROTATE THE VIEW");
      }else{
        previousTwoHandSpan=null;
        previousOrbitPoint=null;
        const pinch=mode==="object-grab";
        if(pinch&&!wasPinching){
          wasPinching=startDrag(smoothedHandPoint);
          handStatusText(wasPinching?"PINCH LOCKED · MOVE TO REPOSITION":"PINCH DETECTED · MOVE OVER A COMPONENT TO GRAB");
        }else if(pinch&&wasPinching){
          moveDrag(smoothedHandPoint);
        }else if(!pinch&&wasPinching){
          stopDrag();handStatusText("RELEASED · PINCH TO GRAB ANOTHER COMPONENT");
        }else{
          handRay(smoothedHandPoint);
          handStatusText(allHands.length>1?"2 HANDS TRACKED · PINCH ONE HAND TO GRAB":"HAND TRACKED · PINCH THUMB + INDEX TO GRAB");
        }
      }
      handCursor.classList.toggle("orbiting",mode==="workspace-orbit");
      const cursorLabel=handCursor.querySelector("span");
      if(cursorLabel)cursorLabel.textContent=mode==="workspace-orbit"?"HOLO POINTER · ORBIT VIEW":mode==="workspace-zoom"?"HOLO POINTER · TWO-HAND ZOOM":"HOLO POINTER · PINCH TO GRAB";
      if(handHud){
        const count=allHands.length;
        handHud.querySelector("[data-hand-count]").textContent=count+" HAND"+(count===1?"":"S")+" TRACKED";
        handHud.querySelector("[data-gesture-state]").textContent=mode==="workspace-zoom"?"TWO-HAND / ZOOM":mode==="workspace-orbit"?"OPEN PALM / ORBIT":handGesture==="pinch"?"PINCH / GRAB":"OPEN / AIM";
      }
    }else{
      handMisses++;
      if(handMisses>=3){
        handCursor.classList.remove("visible","pinching","orbiting");drawHandSkeletons([]);
        handHud?.classList.remove("active");
        smoothedHandPoint=null;handGesture="open";handGestureStates=[];previousTwoHandSpan=null;previousOrbitPoint=null;
        if(wasPinching){stopDrag();handStatusText("HAND LOST · OBJECT RELEASED");}
      }
    }
  }
  handFrame=requestAnimationFrame(handLoop);
}
function stopHand(){handActive=false;handCursor.classList.remove("visible","pinching","orbiting");handHud?.classList.remove("active");drawHandSkeletons([]);if(handFrame)cancelAnimationFrame(handFrame);stopDrag();smoothedHandPoint=null;handGesture="open";handGestureStates=[];previousTwoHandSpan=null;handMisses=0;if(cameraStream)cameraStream.getTracks().forEach(t=>t.stop());cameraStream=null;handVideo.srcObject=null;handVideo.classList.remove("active");if(handLandmarker){handLandmarker.close();handLandmarker=null;}handToggle.textContent="ACTIVATE HAND TRACKING";handStatusText("Camera off · Processing stays on this device.");}
handToggle.addEventListener("click",toggleHand);
window.addEventListener("beforeunload",()=>{if(cameraStream)cameraStream.getTracks().forEach(t=>t.stop());cad[Symbol.for("Comlink.releaseProxy")]?.();});
try{const saved=localStorage.getItem("project-holo-scene");if(saved){deserializeScene(saved).forEach(o=>{objects.push(o);makeMesh(o);});syncScene();}}catch{toast("Saved scene could not be loaded");}
syncScene();



/* HOLO CODEBLOCKS STUDIO — snap-together visual CAD programming */
(()=>{
 const style=document.createElement("style");
 style.textContent=[
 '#codeblocksModal{position:fixed;inset:58px 0 27px;z-index:20;background:#030a12f5;backdrop-filter:blur(18px);display:none;grid-template-rows:58px 1fr}',
 '#codeblocksModal.open{display:grid}',
 '.cb-head{display:flex;align-items:center;justify-content:space-between;padding:10px 20px;border-bottom:1px solid #3bdcf055;gap:12px}',
 '.cb-head strong{letter-spacing:.2em;color:#8df7ff;font-size:12px}.cb-layout{display:grid;grid-template-columns:205px minmax(280px,1fr) 225px;min-height:0}',
 '.cb-pane{padding:15px;overflow:auto;border-right:1px solid #3bdcf033;background:#061522aa}.cb-pane:last-child{border-right:0;border-left:1px solid #3bdcf033}',
 '.cb-block{display:block;width:100%;text-align:left;margin:7px 0;padding:12px;border-radius:8px;color:#e5fbff;background:linear-gradient(110deg,#123c53,#0a2538);border:1px solid #4bdff077;box-shadow:0 5px 18px #0004;cursor:pointer}',
 '.cb-block small{display:block;color:#8dbacb;margin-top:4px;font-size:9px;line-height:1.5}',
 '.cb-search{width:100%;box-sizing:border-box;margin:8px 0 12px;padding:10px 11px;background:#06131f;border:1px solid #28566b;border-radius:6px;color:#e9fbff;font-size:11px;outline:none}.cb-search:focus{border-color:#65f4e2;box-shadow:0 0 0 2px #65f4e222}',
 '.cb-card[data-type="move"],.cb-card[data-type="move-to"],.cb-card[data-type="rotate"],.cb-card[data-type="scale"],.cb-card[data-type="scale-xyz"],.cb-card[data-type="set-size"],.cb-card[data-type="copy"],.cb-card[data-type^="set-color"],.cb-card[data-type="group"],.cb-card[data-type="ungroup"],.cb-card[data-type="hide"],.cb-card[data-type="show"],.cb-card[data-type="delete-object"],.cb-card[data-type="select-all"],.cb-card[data-type="select-object"],.cb-card[data-type="set-mode"]{border-color:#9d85ff;background:linear-gradient(110deg,#292b5b,#17223c)}',
 '.cb-stack{padding:20px;overflow:auto;background:radial-gradient(ellipse at 50% 20%,#0d2a3b,#06101b 75%)}',
 '.cb-card{position:relative;max-width:690px;margin:8px auto;padding:12px 14px 14px;border:1px solid #4adff088;border-radius:8px;background:linear-gradient(110deg,#10384b,#0a2031);box-shadow:0 8px 25px #0005;transition:margin .15s,border-color .15s;z-index:1}',
 '.cb-card[data-type="repeat-start"],.cb-card[data-type="repeat-end"]{border-color:#c49aff;background:linear-gradient(110deg,#38265a,#1a1936)}',
 '.cb-card[data-type="setvar"]{border-color:#ffce83;background:linear-gradient(110deg,#4a3420,#261d18)}',
 '.cb-card[data-type="move"],.cb-card[data-type="move-to"],.cb-card[data-type="rotate"],.cb-card[data-type="scale"],.cb-card[data-type="scale-xyz"],.cb-card[data-type="set-size"],.cb-card[data-type="copy"],.cb-card[data-type="set-color"],.cb-card[data-type="set-color-rgb"],.cb-card[data-type="set-color-hsb"],.cb-card[data-type="create-group"],.cb-card[data-type="select-all"]{border-color:#b58bfa;background:linear-gradient(110deg,#38265a,#1a1936)}',
 '.cb-card.cb-invalid{border-color:#ff7d91;box-shadow:0 0 15px #ff496633}',
 '.cb-card header{display:flex;justify-content:space-between;align-items:center;color:#83f4ff;font-size:10px;letter-spacing:.1em;margin-bottom:9px;gap:8px}',
 '.cb-drag{cursor:grab;user-select:none;touch-action:none;font-weight:700}.cb-drag:active{cursor:grabbing}',
 '.cb-card label{display:inline-grid;gap:4px;color:#8bb7c8;font-size:9px;margin:4px 7px 0 0}',
 '.cb-card input,.cb-card select{width:88px;padding:7px;background:#06131f;border:1px solid #28566b;border-radius:4px;color:#e9fbff}',
 '.cb-card button{padding:5px 7px;font-size:9px}.cb-run{background:linear-gradient(100deg,#14745f,#10516a);color:#dffff7;border-color:#70ffe0;padding:9px 13px!important}',
 '.cb-muted{color:#86adbd;font-size:10px;line-height:1.6}.cb-actions{display:flex;gap:7px;flex-wrap:wrap;margin-top:12px}',
 '.cb-drop{height:12px;max-width:690px;margin:0 auto;border-radius:7px;position:relative;transition:height .12s,background .12s;cursor:pointer}',
 '.cb-drop:after{content:"";position:absolute;left:0;right:0;top:5px;border-top:1px dashed #42748b66}',
 '.cb-drop.active{height:25px;background:#58f1d01c}.cb-drop.active:after{top:12px;border-color:#75ffe0;border-width:2px}',
 '.cb-drop.selected{height:23px;background:#45e5d018}.cb-drop.selected:after{top:11px;border-color:#73ffe0;border-width:2px}',
 '.cb-nest{border-left:2px solid #b58bfa99;border-radius:0 0 0 8px}',
 '.cb-hint{font-size:9px;color:#9fc2d1;margin-top:8px;line-height:1.6}',
 '.cb-preview{white-space:pre-wrap;padding:10px;border-radius:6px;background:#06131f;border:1px solid #28566b;color:#9fd7e4;font:10px/1.65 ui-monospace,monospace;min-height:78px}',
 '.cb-good{color:#80ffd5}.cb-bad{color:#ff9eac}.cb-toolbar{display:flex;gap:6px;align-items:center}.cb-toolbar button{white-space:nowrap}',
 '@media(max-width:760px){#codeblocksModal{inset:54px 0 28px}.cb-layout{grid-template-columns:145px 1fr}.cb-pane:last-child{display:none}.cb-pane{padding:9px}.cb-stack{padding:8px}.cb-card input{width:66px}.cb-head{padding:8px 10px}.cb-head strong{font-size:9px}.cb-toolbar button{padding:7px;font-size:9px}}',
 '@media(max-width:440px){.cb-layout{grid-template-columns:112px 1fr}.cb-block{padding:9px 7px;font-size:9px}.cb-block small{font-size:8px}.cb-card{padding:9px 7px}.cb-card header{font-size:8px}.cb-card button{padding:4px}.cb-card input,.cb-card select{width:58px;padding:6px 3px}}'
 ].join("\n");
 document.head.append(style);
 const modal=document.createElement("section");modal.id="codeblocksModal";modal.setAttribute("aria-label","Codeblocks visual CAD editor");
 modal.innerHTML='<div class="cb-head"><strong>HOLO / CODEBLOCKS STUDIO</strong><div class="cb-toolbar"><button id="cbRun" class="cb-run">▶ RUN</button><button id="cbClose">CLOSE ✕</button></div></div><div class="cb-layout"><aside class="cb-pane"><h3 class="section-title">ADD A BLOCK</h3><input id="cbSearch" class="cb-search" type="search" placeholder="Search blocks…" aria-label="Search blocks"><button class="cb-block" data-block="base">▰ BASE SOLID<small>Start your CAD part</small></button><button class="cb-block cb-modify" data-block="new-solid">▰ NEW SOLID<small>Create a separate selectable object</small></button><button class="cb-block cb-modify" data-block="new-hole">◉ NEW HOLE<small>Create a separate subtractive tool</small></button><button class="cb-block" data-block="boss">＋ ADD BOSS<small>Add material to the solid</small></button><button class="cb-block" data-block="pocket">⊖ POCKET / CUT<small>Remove material</small></button><button class="cb-block" data-block="fillet">◜ FILLET<small>Round eligible edges</small></button><button class="cb-block" data-block="chamfer">◇ CHAMFER<small>Bevel eligible edges</small></button><div class="divider"></div><h3 class="section-title">MODIFY · OBJECT</h3><button class="cb-block cb-modify" data-block="select-all">▣ SELECT ALL<small>Select every independent object</small></button><button class="cb-block cb-modify" data-block="select-object">▣ SELECT OBJECT<small>Select by object ID or name</small></button><button class="cb-block cb-modify" data-block="move">↔ MOVE<small>Offset the selected shape(s)</small></button><button class="cb-block cb-modify" data-block="move-to">⌖ MOVE TO<small>Set an exact position</small></button><button class="cb-block cb-modify" data-block="rotate">⟳ ROTATE<small>Rotate around an axis</small></button><button class="cb-block cb-modify" data-block="scale">⤢ SCALE<small>Uniform scaling</small></button><button class="cb-block cb-modify" data-block="scale-xyz">⤢ SCALE XYZ<small>Scale each axis independently</small></button><button class="cb-block cb-modify" data-block="set-size">↔ SET SIZE<small>Set exact dimensions</small></button><button class="cb-block cb-modify" data-block="copy">▣ COPY<small>Duplicate the latest shape</small></button><button class="cb-block cb-modify" data-block="set-color">◉ SET COLOR<small>Apply a hex color</small></button><button class="cb-block cb-modify" data-block="set-color-rgb">RGB SET COLOR<small>Red, green and blue · 0–255</small></button><button class="cb-block cb-modify" data-block="set-color-hsb">HSB SET COLOR<small>Hue 0–360 · saturation/brightness 0–100</small></button><button class="cb-block cb-modify" data-block="group">▦ GROUP SELECTED<small>Fuse solids and subtract grouped holes</small></button><button class="cb-block cb-modify" data-block="ungroup">▤ UNGROUP<small>Keep objects separate</small></button><button class="cb-block cb-modify" data-block="hide">◌ HIDE<small>Hide selected objects</small></button><button class="cb-block cb-modify" data-block="show">◉ SHOW<small>Show selected objects</small></button><button class="cb-block cb-modify" data-block="delete-object">⌫ DELETE OBJECT<small>Remove selected objects</small></button><button class="cb-block cb-modify" data-block="set-mode">◈ SET SOLID / HOLE<small>Change the boolean role</small></button><button class="cb-block cb-modify" data-block="position-reporter">ƒ POSITION REPORTER<small>Read object min/max position</small></button><button class="cb-block cb-modify" data-block="size-reporter">ƒ SIZE REPORTER<small>Read object size along an axis</small></button><div class="divider"></div><h3 class="section-title">PROGRAM LOGIC</h3><button class="cb-block" data-block="repeat-start">↻ REPEAT LOOP<small>Adds a matching END automatically. New blocks go inside it.</small></button><button class="cb-block" data-block="setvar">x = VALUE<small>Create a reusable numeric variable</small></button><p class="cb-muted">Click a gap in the program to choose where new blocks are inserted. Drag blocks to a glowing snap point.</p></aside><div class="cb-stack" id="cbStack" aria-label="Visual program workspace"></div><aside class="cb-pane"><h3 class="section-title">LIVE PROGRAM CHECK</h3><div id="cbStatus" class="cb-muted" role="status" aria-live="polite">READY · WAITING FOR BLOCKS</div><div id="cbPreview" class="cb-preview">Add a BASE SOLID to begin.</div><div class="cb-actions"><button id="cbExample">LOAD EXAMPLE</button><button id="cbClear">CLEAR</button></div><p class="cb-hint">Dimensions accept numbers or variables. Examples: $radius · $i * 12 · $i * $spacing</p><p class="cb-hint">Your program is saved automatically in this browser.</p></aside></div>';
 document.body.append(modal);
 const paletteButtons=[...modal.querySelectorAll(".cb-block")];
 modal.querySelector("#cbSearch").addEventListener("input",event=>{
  const query=event.target.value.trim().toLowerCase();
  paletteButtons.forEach(button=>{button.hidden=Boolean(query)&&!button.textContent.toLowerCase().includes(query);});
 });
 const blocks=[];let serial=0,insertAt=0;
 const specs={
  base:{title:"BASE SOLID",fields:[["profile","Profile","select",["rectangle","circle"]],["width","Width · mm","text","40"],["depth","Depth · mm","text","30"],["diameter","Diameter · mm","text","20"],["height","Height · mm","text","10"],["x","X · mm","text","0"],["y","Y · mm","text","0"],["z","Z · mm","text","0"]]},
  boss:{title:"ADDITIVE BOSS",fields:[["profile","Profile","select",["rectangle","circle"]],["width","Width · mm","text","20"],["depth","Depth · mm","text","20"],["diameter","Diameter · mm","text","12"],["height","Height · mm","text","8"],["x","X · mm","text","0"],["y","Y · mm","text","0"],["z","Z · mm","text","10"]]},
  pocket:{title:"POCKET / CUT",fields:[["profile","Profile","select",["circle","rectangle"]],["width","Width · mm","text","10"],["depth","Depth · mm","text","10"],["diameter","Diameter · mm","text","8"],["height","Height · mm","text","14"],["x","X · mm","text","0"],["y","Y · mm","text","0"],["z","Z · mm","text","-1"]]},
  fillet:{title:"EDGE FILLET",fields:[["radius","Radius · mm","text","1"]]},
  chamfer:{title:"EDGE CHAMFER",fields:[["radius","Distance · mm","text","1"]]},
  "select-all":{title:"SELECT ALL OBJECTS",fields:[]},
  "select-object":{title:"SELECT OBJECT",fields:[["objectId","Object ID or name","text","object-1"]]},
  "new-solid":{title:"NEW INDEPENDENT SOLID",fields:[["profile","Profile","select",["rectangle","circle"]],["width","Width · mm","text","20"],["depth","Depth · mm","text","20"],["diameter","Diameter · mm","text","12"],["height","Height · mm","text","10"],["x","X · mm","text","20"],["y","Y · mm","text","0"],["z","Z · mm","text","0"]]},
  "new-hole":{title:"NEW HOLE TOOL",fields:[["profile","Profile","select",["circle","rectangle"]],["width","Width · mm","text","10"],["depth","Depth · mm","text","10"],["diameter","Diameter · mm","text","8"],["height","Height · mm","text","14"],["x","X · mm","text","0"],["y","Y · mm","text","0"],["z","Z · mm","text","-1"]]},
  group:{title:"GROUP SELECTED",fields:[]},
  ungroup:{title:"UNGROUP SELECTED",fields:[]},
  hide:{title:"HIDE SELECTED",fields:[]},
  show:{title:"SHOW SELECTED",fields:[]},
  "delete-object":{title:"DELETE SELECTED OBJECTS",fields:[]},
  "set-mode":{title:"SET BOOLEAN ROLE",fields:[["mode","Role","select",["solid","hole"]]]},
  move:{title:"MOVE OBJECT",fields:[["x","X · mm","text","0"],["y","Y · mm","text","0"],["z","Z · mm","text","10"]]},
  "move-to":{title:"MOVE TO POSITION",fields:[["x","X · mm","text","0"],["y","Y · mm","text","0"],["z","Z · mm","text","0"]]},
  rotate:{title:"ROTATE OBJECT",fields:[["axis","Axis","select",["z","x","y"]],["angle","Degrees","text","90"]]},
  scale:{title:"SCALE OBJECT",fields:[["factor","Scale factor","text","1.5"]]},
  "scale-xyz":{title:"SCALE XYZ",fields:[["x","X factor","text","1.5"],["y","Y factor","text","1"],["z","Z factor","text","1"]]},
  "set-size":{title:"SET OBJECT SIZE",fields:[["width","Width · mm","text","40"],["depth","Depth · mm","text","30"],["diameter","Diameter · mm","text","20"],["height","Height · mm","text","10"]]},
  copy:{title:"COPY OBJECT",fields:[["offsetX","Offset X · mm","text","10"],["offsetY","Offset Y · mm","text","0"],["offsetZ","Offset Z · mm","text","0"]]},
  "set-color":{title:"SET COLOR",fields:[["color","Color","color","#35e0c1"]]},
  "set-color-rgb":{title:"SET COLOR RGB",fields:[["r","Red · 0–255","text","53"],["g","Green · 0–255","text","224"],["b","Blue · 0–255","text","193"]]},
  "set-color-hsb":{title:"SET COLOR HSB",fields:[["h","Hue · 0–360","text","180"],["s","Saturation · 0–100","text","70"],["b","Brightness · 0–100","text","90"]]},
  "create-group":{title:"CREATE GROUP",fields:[]},
  "position-reporter":{title:"POSITION REPORTER",fields:[["name","Save as variable","text","left"],["axis","Axis","select",["x","y","z"]],["edge","Edge","select",["min","max"]]]},
  "size-reporter":{title:"SIZE REPORTER",fields:[["name","Save as variable","text","partWidth"],["axis","Axis","select",["x","y","z"]]]},
  "repeat-start":{title:"REPEAT N TIMES",fields:[["count","Iterations","text","4"],["indexVar","Index variable","text","i"]]},
  "repeat-end":{title:"END REPEAT",fields:[]},
  setvar:{title:"SET VARIABLE",fields:[["name","Variable name","text","radius"],["value","Numeric value","text","2"]]}
 };
 const stack=modal.querySelector("#cbStack"),status=modal.querySelector("#cbStatus"),preview=modal.querySelector("#cbPreview");
 let previewTimer=null,previewRevision=0,previewBusy=false,pendingPreview=null,cadPreview=null;
 const persist=()=>{try{localStorage.setItem("project-holo-codeblocks",JSON.stringify(blocks));}catch{}};
 function disposePreview(){
  if(cadPreview){cadGroup.remove(cadPreview);cadPreview.traverse(n=>{if(n.geometry)n.geometry.dispose();if(n.material){if(Array.isArray(n.material))n.material.forEach(m=>m.dispose());else n.material.dispose();}});cadPreview=null;}
  if(cadBody)cadBody.visible=true;
 }
 function clearPreview(){
  previewRevision++;clearTimeout(previewTimer);pendingPreview=null;disposePreview();
 }
 async function renderPreviewGeometry(program,revision){
  if(previewBusy){pendingPreview={program,revision};return;}
  previewBusy=true;
  try{
   const result=await cad.meshScene(program.scene||program);
   if(revision===previewRevision&&modal.classList.contains("open")){
    disposePreview();const next=meshCAD(result);
    next.traverse(n=>{if(n.isMesh){n.material=n.material.clone();n.material.transparent=true;n.material.opacity=.3;n.material.depthWrite=false;}else if(n.isLineSegments&&n.material){n.material=n.material.clone();n.material.opacity=.82;}});
    cadPreview=next;cadGroup.add(cadPreview);if(cadBody)cadBody.visible=false;
    preview.textContent+="\nGEOMETRY     LIVE PREVIEW READY";
   }
  }catch(e){if(revision===previewRevision)preview.textContent+="\nPREVIEW      "+(e?.message||"Geometry preview unavailable");}
  finally{
   previewBusy=false;
   if(pendingPreview){const next=pendingPreview;pendingPreview=null;if(next.revision===previewRevision)renderPreviewGeometry(next.program,next.revision);}
  }
 }
 function schedulePreview(program){
  const revision=++previewRevision;clearTimeout(previewTimer);
  previewTimer=setTimeout(()=>renderPreviewGeometry(program,revision),700);
 }
 function updatePreview(){
  if(!blocks.length){clearPreview();status.textContent="READY · ADD A BASE SOLID";preview.textContent="Add a BASE SOLID to begin.";status.className="cb-muted";return;}
  try{
   const compiled=compileCodeblocks(blocks),loops=blocks.filter(b=>b.type==="repeat-start").length;
   status.textContent="PROGRAM VALID · "+compiled.length+" GENERATED CAD FEATURES";status.className="cb-muted cb-good";
   preview.textContent="BLOCKS       "+blocks.length+"\nCAD FEATURES "+compiled.length+"\nLOOPS        "+loops+"\nSTATUS       READY TO RUN";
   if(modal.classList.contains("open"))schedulePreview(compiled.scene);
  }catch(e){
   clearPreview();status.textContent="NEEDS ATTENTION · "+e.message;status.className="cb-muted cb-bad";
   const structure=inspectCodeblockStructure(blocks);
   preview.textContent="BLOCKS       "+blocks.length+"\nLOOPS        "+blocks.filter(b=>b.type==="repeat-start").length+"\nISSUE        "+e.message;
   if(structure.errors.length)preview.textContent+="\nLOOP ERRORS  "+structure.errors.length;
  }
 }
 function pairFor(index,structure){
  for(const [start,end] of structure.pairs)if(index===start||index===end)return [start,end];
  return [index,index];
 }
 function moveBlock(from,to){
  const structure=inspectCodeblockStructure(blocks),[start,end]=pairFor(from,structure),length=end-start+1;
  if(to>=start&&to<=end+1)return;
  const group=blocks.splice(start,length);if(to>end)to-=length;
  blocks.splice(Math.max(0,Math.min(to,blocks.length)),0,...group);
  insertAt=Math.max(0,Math.min(to+length,blocks.length));render();
 }
 function removeBlock(index){
  const structure=inspectCodeblockStructure(blocks),[start,end]=pairFor(index,structure);
  blocks.splice(start,end-start+1);insertAt=Math.min(start,blocks.length);render();
 }
 function makeBlock(type){
  const spec=specs[type],b={id:++serial,type};
  spec.fields.forEach(([key,,kind,initial])=>b[key]=kind==="select"?initial[0]:initial);
  return b;
 }
 function addBlock(type){
  if(type==="base"&&blocks.some(b=>b.type==="base")){status.textContent="Only one BASE SOLID is allowed.";return;}
  if(type!=="base"&&!blocks.some(b=>b.type==="base")){status.textContent="Add BASE SOLID first.";return;}
  const block=makeBlock(type);
  if(type==="repeat-start"){
   const end=makeBlock("repeat-end");blocks.splice(insertAt,0,block,end);insertAt++;
  }else{blocks.splice(insertAt,0,block);insertAt++;}
  render();
 }
 function dropZone(index,selected){
  const zone=document.createElement("div");zone.className="cb-drop"+(selected?" selected":"");zone.tabIndex=0;zone.setAttribute("role","button");zone.setAttribute("aria-label","Insert new block at position "+(index+1));zone.title="Click to choose where new blocks are inserted";
  zone.addEventListener("click",()=>{insertAt=index;render();});
  zone.addEventListener("keydown",e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();insertAt=index;render();}});
  zone.addEventListener("dragover",e=>{e.preventDefault();zone.classList.add("active");e.dataTransfer.dropEffect="move";});
  zone.addEventListener("dragleave",()=>zone.classList.remove("active"));
  zone.addEventListener("drop",e=>{e.preventDefault();zone.classList.remove("active");const from=Number(e.dataTransfer.getData("text/plain"));if(Number.isInteger(from))moveBlock(from,index);});
  return zone;
 }
 function render(){
  stack.innerHTML="";
  if(!blocks.length){stack.append(dropZone(0,true));const empty=document.createElement("p");empty.className="cb-muted";empty.style.textAlign="center";empty.textContent="Your program starts here. Add a BASE SOLID from the palette.";stack.append(empty);persist();updatePreview();return;}
  const structure=inspectCodeblockStructure(blocks),invalid=new Set(structure.errors.map(e=>e.index));
  blocks.forEach((b,i)=>{
   stack.append(dropZone(i,insertAt===i));
   const spec=specs[b.type],card=document.createElement("article");
   card.className="cb-card"+(structure.depths[i]?" cb-nest":"")+(invalid.has(i)?" cb-invalid":"");
   card.dataset.type=b.type;card.style.marginLeft=(structure.depths[i]*22)+"px";card.style.maxWidth="calc(690px - "+(structure.depths[i]*22)+"px)";
   const header=document.createElement("header"),title=document.createElement("span"),tools=document.createElement("span");title.className="cb-drag";title.draggable=true;title.textContent="⠿ "+String(i+1).padStart(2,"0")+" / "+spec.title;title.title="Drag to a glowing insertion point";
   title.addEventListener("dragstart",e=>{e.dataTransfer.effectAllowed="move";e.dataTransfer.setData("text/plain",String(i));});
   const up=document.createElement("button"),down=document.createElement("button"),remove=document.createElement("button");
   up.textContent="↑";up.title="Move block up";down.textContent="↓";down.title="Move block down";remove.textContent="✕";remove.title="Remove block";
   up.disabled=i===0;down.disabled=i===blocks.length-1;
   up.addEventListener("click",()=>moveBlock(i,i-1));down.addEventListener("click",()=>moveBlock(i,i+2));remove.addEventListener("click",()=>removeBlock(i));
   tools.append(up,down,remove);header.append(title,tools);card.append(header);
   spec.fields.forEach(([key,label,type,initial])=>{
    const wrap=document.createElement("label");wrap.textContent=label;let input;
    if(type==="select"){input=document.createElement("select");initial.forEach(v=>{const o=document.createElement("option");o.value=v;o.textContent=v.toUpperCase();input.append(o);});}
    else{input=document.createElement("input");input.type=type==="color"?"color":"text";input.spellcheck=false;input.placeholder=key==="value"?"number or $i":"number or $variable";}
    input.value=b[key]??(type==="select"?initial[0]:initial);input.setAttribute("aria-label",label);
    input.addEventListener("input",()=>{b[key]=type==="select"?input.value:input.value.trim();persist();updatePreview();});
    wrap.append(input);card.append(wrap);
   });
   if(b.type==="repeat-start"){const hint=document.createElement("div");hint.className="cb-hint";hint.textContent="Indented blocks run inside this loop. Its matching END is added automatically.";card.append(hint);}
   if(b.type==="repeat-end"){const hint=document.createElement("div");hint.className="cb-hint";hint.textContent="End of this loop";card.append(hint);}
   stack.append(card);
  });
  stack.append(dropZone(blocks.length,insertAt===blocks.length));persist();updatePreview();
 }
 modal.querySelectorAll("[data-block]").forEach(btn=>btn.addEventListener("click",()=>addBlock(btn.dataset.block)));
 modal.querySelector("#cbRun").addEventListener("click",async()=>{
  try{
   const compiled=compileCodeblocks(blocks),previous=[...cadFeatures],previousScene=cadSceneState;
   const result=await cad.meshScene(compiled.scene),next=meshCAD(result);
   disposeCAD();cadBody=next;cadGroup.add(cadBody);cadSceneState=compiled.scene;
   cadFeatures.splice(0,cadFeatures.length,...compiled);renderHistory();
   status.textContent="PROGRAM EXECUTED · "+compiled.scene.objects.length+" INDEPENDENT OBJECTS";status.className="cb-muted cb-good";modal.classList.remove("open");clearPreview();toast("HOLO SCENE GENERATED");
   dirty=true;syncScene();fitView();
  }catch(e){status.textContent="PROGRAM ERROR · "+e.message;status.className="cb-muted cb-bad";}
 });
 modal.querySelector("#cbClose").addEventListener("click",()=>{modal.classList.remove("open");clearPreview();});
 modal.querySelector("#cbClear").addEventListener("click",()=>{if(blocks.length&&!confirm("Clear the visual program?"))return;blocks.splice(0);insertAt=0;render();status.textContent="PROGRAM CLEARED";});
 modal.querySelector("#cbExample").addEventListener("click",()=>{
  blocks.splice(0,blocks.length,
   {id:++serial,type:"base",profile:"rectangle",width:"60",depth:"40",height:"10",x:"0",y:"0",z:"0"},
   {id:++serial,type:"setvar",name:"spacing",value:"14"},
   {id:++serial,type:"repeat-start",count:"3",indexVar:"i"},
   {id:++serial,type:"boss",profile:"circle",diameter:"8",height:"5",x:"$i * $spacing",y:"0",z:"10"},
   {id:++serial,type:"repeat-end"},
   {id:++serial,type:"fillet",radius:"1"}
  );insertAt=4;render();
 });
 const open=document.createElement("button");open.id="codeblocksBtn";open.textContent="CODEBLOCKS";document.querySelector(".top-actions").prepend(open);open.addEventListener("click",()=>{modal.classList.add("open");updatePreview();});
 modal.addEventListener("keydown",e=>{if(e.key==="Escape"){modal.classList.remove("open");clearPreview();}});
 try{const saved=JSON.parse(localStorage.getItem("project-holo-codeblocks")||"[]");if(Array.isArray(saved)&&saved.length&&saved.every(b=>b&&specs[b.type])){blocks.push(...saved);serial=saved.reduce((max,b)=>Math.max(max,Number(b.id)||0),0);insertAt=blocks.length;}}catch{}
 render();
})();
