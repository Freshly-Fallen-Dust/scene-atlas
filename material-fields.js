export function validateMaterialFields(template, parameters) {
  const number = (min=-Infinity,max=Infinity) => value => Number.isFinite(value) && value>=min && value<=max;
  const vector = (length,check=number()) => value => Array.isArray(value) && value.length===length && value.every(check);
  const hex = value => typeof value==='string' && /^#[a-f\d]{6}$/i.test(value);
  const rgba = vector(4,number(0,255));
  const unit = number(0,1);
  const standard = {baseColor:rgba,baseColorIntensity:vector(3),roughness:unit,metallic:unit,specularIntensity:unit};
  const fields = {
    'builtin-standard':{...standard,uvScaleOffset:vector(4)},
    outline:{...standard,outlineWidth:number(0),outlineColor:rgba,emissiveColor:rgba,emissiveIntensity:vector(3),backFaceCulling:v=>typeof v==='boolean'},
    silhouette:{outlineColor:rgba,outlinePixels:number(0)},
    ocean:{color:rgba,causticColor:rgba,foamScale:vector(2),foamSpeed:vector(2),foamRange:unit,distortion:number(),causticStrength:number(),causticScale:number(),causticSpeed:number(),causticDispersion:number()},
    glow:{baseColor:hex,rimColor:hex,centerColor:hex,rimIntensity:number(0),rimPower:number(0),opacity:unit},
    toon:{lightDirection:vector(3),thresholds:vector(3,unit),palette:vector(4,hex),hatchAngles:vector(2),waveScale:number(0),waveThreshold:unit,multiplyFactor:unit},
    'iridescent-metal':{metallic:unit,specularSize:number(0,8),specularDivisor:number(.05,16),specularRoughness:unit,reflectionVoronoi:v=>number(.05,20)(v?.scale),reflectionContrast:number(0,10),reflectionBrightness:number(-1,1),reflectionHSV:v=>vector(3)(v)&&unit(v[2])}
  }[template];
  for(const [key,check] of Object.entries(fields)){
    if(!check(parameters[key]))throw Error('材质参数缺失或无效：'+key);
  }
  if(parameters.alphaTest!==undefined&&!unit(parameters.alphaTest))throw Error('材质参数无效：alphaTest');
}
