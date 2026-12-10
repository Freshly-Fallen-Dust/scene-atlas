import { groups,presets } from './presets.js';

export function validatePreset(input){
  if(input?.format!=='scene-atlas-preset'||input.version!==1)
    throw Error('请选择图鉴导出的版本 1 场景 JSON。');
  const title=typeof input.title==='string'?input.title.trim():'';
  if(!title||title.length>40)throw Error('预设名称须为 1 至 40 字。');
  const description=typeof input.description==='string'?input.description.trim():'';
  if(description.length>120)throw Error('场景说明最多 120 字。');
  const values=structuredClone(presets[0].values);
  const mode=input.parameters?.shadows?.type;
  for(const [group,,fields] of groups){
    for(const [key,label,type,min,max] of fields){
      const map=['pcf','bias','normalBias','distance','resolution'];
      const planar=['planeHeight','color','alpha','direction','offset'];
      if(group==='shadows'&&((mode==='Planar'&&map.includes(key))||(mode==='ShadowMap'&&planar.includes(key))))continue;
      let value=input.parameters?.[group]?.[key];
      if(key==='resolution'&&value===undefined)value=1024;
      const valid={
        color:()=>typeof value==='string'&&/^#[0-9a-f]{6}$/i.test(value),
        number:()=>Number.isFinite(value)&&value>=min&&value<=max,
        bool:()=>typeof value==='boolean',
        select:()=>min.includes(value),
        vector:()=>Array.isArray(value)&&value.length===3&&value.every(x=>Number.isFinite(x)&&Math.abs(x)<=100)
      };
      if(!valid[type]())throw Error('参数无效：'+label);
      values[group][key]=value;
    }
  }
  const alpha=input.parameters.ambient.groundAlpha??255;
  if(!Number.isInteger(alpha)||alpha<0||alpha>255)throw Error('地面反射透明度无效。');
  values.ambient.groundAlpha=alpha;
  return {title,description,values};
}
