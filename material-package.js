function validateCustomSurface(input){
  const title=typeof input.title==='string'?input.title.trim():'';
  const description=typeof input.description==='string'?input.description.trim():'';
  const expression=input.expression;
  if(input.version!==2||input.templateVersion!==1||!title||title.length>40||description.length>120)throw Error('请检查着色器模板版本、名称与说明。');
  if(typeof expression!=='string'||expression.length>1200||!/^[a-zA-Z0-9_.,+*\/()\s-]+$/.test(expression)||/\/\*|\/\//.test(expression))throw Error('请输入一个返回 vec3 的 GLSL 表达式。');
  const tokens=expression.match(/[a-zA-Z_]\w*/g)??[];
  const allowed=new Set('vec2 vec3 vec4 float sin cos abs pow min max clamp mix smoothstep dot normalize fract floor length x y z r g b xy xyz rgb uv normal position facing amount'.split(' '));
  let depth=0;
  for(const ch of expression){
    if(ch==='(')depth++;
    if(ch===')'&&--depth<0)throw Error('着色表达式括号不匹配。');
  }
  if(depth||tokens.some(token=>!allowed.has(token)))throw Error('着色表达式含有不支持的名称或括号。');
  const amount=input.parameters?.amount;
  if(!Number.isFinite(amount)||amount<0||amount>1)throw Error('强度 amount 必须为 0 至 1。');
  return {format:'scene-atlas-material',version:2,template:'custom-surface',templateVersion:1,title,description,expression,parameters:{amount}};
}
function atlasBuiltIn(input){
  if(input.template==='custom-surface')return validateCustomSurface(input);
  const source=input.template??(input.version===1?input.id:undefined);
  const standard=['roadfloorturn_roadfloorturn_color','white','dimian','heisedimian','grass','leather','road-surface','snow-surface','blue-stone','corrosion','beige-tile'];
  const key=standard.includes(source)?'builtin-standard':source==='black-outline'?'outline':source;
  const variant=input.variant??(source!==key?source:undefined);
  if(variant!==undefined&&!(key==='builtin-standard'?standard.includes(variant):key==='outline'&&['outline','black-outline'].includes(variant)))
    throw Error('不支持此材质变体。');
  if(!['outline','silhouette','ocean','toon','glow','builtin-standard','iridescent-metal'].includes(key))
    throw Error('无法识别内置材质模板。');
  if(input.templateVersion!==undefined&&input.templateVersion!==1)throw Error('不支持此材质模板版本。');
  const title=typeof input.title==='string'?input.title.trim():'';
  const description=typeof input.description==='string'?input.description.trim():'';
  const parameters=input.parameters;
  if(!title||title.length>40||description.length>120||!parameters||typeof parameters!=='object'||Array.isArray(parameters))
    throw Error('请检查材质名称、说明和参数。');
  validateMaterialFields(key,parameters);
  const roughnessMap=input.roughnessMap;
  if(roughnessMap!==undefined&&(key!=='builtin-standard'||typeof roughnessMap!=='string'||roughnessMap.length>2800000||!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(roughnessMap)))throw Error('粗糙度贴图无效。');
  const albedo=input.albedo;
  if(albedo!==undefined&&(key!=='builtin-standard'||
    typeof albedo!=='string'||albedo.length>2800000||!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(albedo)))
    throw Error('颜色贴图仅支持 2 MiB 以内的 PNG、JPEG 或 WebP。');
  return {format:'scene-atlas-material',version:2,template:key,templateVersion:1,...(variant&&{variant}),title,description,parameters,...(roughnessMap&&{roughnessMap}),...(albedo&&{albedo})};
}
function checkPresetFormat(input){
  if(!input||typeof input!=='object'||Array.isArray(input))
    throw Error('预设 JSON 的最外层必须是对象。');
  if(typeof input.format!=='string'||!input.format.trim())
    throw Error('缺少预设格式标识 format。请选择场景图鉴导出的预设 JSON 或独立材质包。');
  if(!['scene-atlas-preset','scene-atlas-material'].includes(input.format))
    throw Error('不支持的预设格式。请选择场景或材质预设 JSON。');
  const scene=input.format==='scene-atlas-preset';
  if(scene?input.version!==1:![1,2].includes(input.version))
    throw Error(scene?'场景预设须使用数字版本 1。':'材质预设须使用数字版本 1 或 2。');
}
export function validateSubmission(input){
  checkPresetFormat(input);
  function checkNested(value,depth=0){
    if(!value||typeof value!=='object')return;
    if(depth>48)throw Error('参数嵌套过深。');
    for(const [key,child] of Object.entries(value)){
      if(!Array.isArray(value)&&(key.includes('.')||/^\d+$/.test(key)))throw Error('参数 '+key+' 必须使用嵌套对象或数组。');
      checkNested(child,depth+1);
    }
  }
  checkNested(input.parameters);
  checkNested(input.integration?.parameters);
  if(input?.format==='scene-atlas-material'&&(input.version===1||(input.version===2&&input.template!==undefined)))return atlasBuiltIn(input);
  if(input?.format!=='scene-atlas-material')return validatePreset(input);
  const title=typeof input.title==='string'?input.title.trim():'';
  const description=typeof input.description==='string'?input.description.trim():'';
  const {preview,integration}=input;
  if(input.version!==2||!title||title.length>40||description.length>120)
    throw Error('请使用版本 2 材质包，名称最多 40 字，说明最多 120 字。');
  if(!preview||!['html','css','js'].every(key=>typeof preview[key]==='string')||!preview.html.trim())
    throw Error('材质包需要提供 HTML、CSS 和 JS 预览字段。');
  if(!integration||typeof integration!=='object'||Array.isArray(integration))
    throw Error('材质包需要提供项目接入配置。');
  return {format:input.format,version:2,title,description,integration,
    preview:{html:preview.html,css:preview.css,js:preview.js}};
}

import {validatePreset} from './preset-schema.mjs';

export const example={
  format:'scene-atlas-material',version:2,title:'风格化排线示例',
  description:'点击球体切换交叉排线。',
  integration:{parameters:{palette:['#701e23','#ac4542','#eda5a7'],hatchAngles:[-45,45],spacing:5},
    notes:'亮度分为三档。在物体坐标中沿两组斜向轴叠加排线。预览用 CSS 示意，3D 项目需在材质 Shader 中实现。'},
  preview:{
    html:'<button aria-label="切换排线"></button>',
    css:'body{display:grid;place-items:center;height:100vh;margin:0;background:#26313d}button{width:min(48vw,58vh);aspect-ratio:1;border:0;border-radius:50%;cursor:pointer;background:radial-gradient(circle at 34% 29%,#eda5a7 0 47%,#ac4542 47% 65%,#701e23 65%);position:relative}button::after{content:"";position:absolute;inset:0;border-radius:inherit;background:repeating-linear-gradient(45deg,#691d2425 0 1px,transparent 1px 5px),repeating-linear-gradient(-45deg,#691d2425 0 1px,transparent 1px 5px)}button.clean::after{display:none}',
    js:'const button=document.querySelector("button");button.onclick=()=>button.classList.toggle("clean");'
  }
};
import {validateMaterialFields} from './material-fields.js';
