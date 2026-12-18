import { Activity, Bone, Box, ChevronDown, createElement, Layers, Lightbulb, Move3d, Orbit, Palette, Settings2, type IconNode } from 'lucide';
import type { Command, SceneObject, SceneRuntime } from '../engine/3d/scene';
import type { XYZ } from '../engine/3d/Physics3D';

function element<K extends keyof HTMLElementTagNameMap>(tag: K, text = '', cls = '') {
  const el = document.createElement(tag);
  if (text) el.textContent = text;
  el.className = cls;
  return el;
}
function input(type: string, label: string, value: string, action: (value: string) => void) {
  const el = element('input');
  el.type = type;
  el.setAttribute('aria-label', label);
  el.value = value;
  el.onchange = () => {
    if (!el.checkValidity() || !el.value.length) el.value = value;
    else action(el.value);
  };
  return el;
}
function check(label: string, on: boolean, action: (on: boolean) => void) {
  const el = element('input');
  el.type = 'checkbox';
  el.setAttribute('aria-label', label);
  el.checked = on;
  el.onchange = () => action(el.checked);
  return el;
}
function numeric(label: string, value: number, action: (n: number) => void, min = -1e6) {
  const el = input('number', label, String(+value.toFixed(4)), v => action(Number(v)));
  el.min = String(min);
  el.max = '1000000';
  el.step = 'any';
  return el;
}
function field(name: string, ...controls: HTMLElement[]) {
  const row = element('div', '', 'field');
  row.append(element('span', name), ...controls);
  return row;
}
function vector(name: string, v: XYZ, action: (next: XYZ) => void, min?: number) {
  return field(name, ...v.map((value, i) => {
    const axis = element('label', '', 'axis');
    axis.append(element('b', 'XYZ'[i]), numeric(name + ' ' + 'XYZ'[i], value, n => {
      const next: XYZ = [...v];
      next[i] = n;
      action(next);
    }, min));
    return axis;
  }));
}
function slider(label: string, value: number, action: (n: number) => void, max = 1) {
  const out = element('output', value.toFixed(2));
  const el = input('range', label, '', n => action(+n));
  el.step = '0.01';
  el.min = '0';
  el.max = String(max);
  el.value = String(value);
  el.oninput = () => out.value = Number(el.value).toFixed(2);
  return field(label, el, out);
}
function options<T extends string>(label: string, value: T, list: [T, string][], action: (n: T) => void) {
  const el = element('select');
  el.setAttribute('aria-label', label);
  for (const [key, title] of list) el.add(new Option(title, key));
  el.value = value;
  el.onchange = () => action(el.value as T);
  return field(label, el);
}
function section(title: string, icon: IconNode, toggle?: HTMLInputElement) {
  const box = element('section', '', 'section');
  const heading = element('h3');
  heading.append(createElement(icon), title);
  if (toggle) heading.append(toggle);
  box.append(heading);
  return box;
}
function swatch(color: string, change: (v: string) => void) {
  return field('颜色', input('color', '颜色', color, change), element('small', color.toUpperCase()));
}

export function drawInspector(panel: HTMLElement, runtime: SceneRuntime, run: (cmd: Command) => void) {
  const file = runtime.export();
  const obj = file.objects.find(item => item.id === runtime.selected);
  const scroll = panel.scrollTop;
  panel.replaceChildren();
  if (!obj) {
    const { settings, camera } = file;
    const config = section('场景设置', Settings2);
    config.append(field('名称', input('text', '场景名称', file.name, name => run({ op: 'scene.rename', name }))),
      swatch(settings.background ?? '#b8d5ec', background => run({ op: 'scene.settings', settings: { background } })),
      options('画质', settings.quality ?? 'auto', [['auto', '自适应'], ['eco', '节能'], ['high', '高清']],
        quality => run({ op: 'scene.settings', settings: { quality } })),
      field('帧率', numeric('帧率', settings.fps ?? 60, fps => run({ op: 'scene.settings', settings: { fps } }), 1)),
      vector('重力', settings.gravity ?? [0, -9.81, 0], gravity => run({ op: 'scene.settings', settings: { gravity } })));
    const lens = section('场景相机', Orbit);
    lens.append(vector('位置', camera.position, position => run({ op: 'camera.set', camera: { ...camera, position } })),
      vector('目标', camera.target, target => run({ op: 'camera.set', camera: { ...camera, target } })),
      field('视角 °', numeric('视角', camera.fov ?? 45, fov => run({ op: 'camera.set', camera: { ...camera, fov } }), 10)));
    panel.append(config, lens);
  } else {
    const { id, kind, body, light, material, lod } = obj;
    const edit = (patch: Partial<Omit<SceneObject, 'id' | 'kind'>>) => run({ op: 'object.update', id, patch });
    const info = runtime.inspect(id);
    const identity = element('div', '', 'identity');
    identity.append(createElement(light ? Lightbulb : Box),
      input('text', '对象名称', obj.name ?? id, name => edit({ name })),
      check('启用对象', obj.active !== false, active => edit({ active })));
    const transform = section('变换', Move3d);
    transform.append(vector('位置', info.position, position => edit({ position })),
      vector('旋转 °', info.rotation.map(v => v * 180 / Math.PI) as XYZ,
        degrees => edit({ rotation: degrees.map(v => v * Math.PI / 180) as XYZ })),
      vector('缩放', info.scale, scale => edit({ scale }), 0.0001));
    if (!body) transform.append(options<string>('父级', obj.parent ?? '', [['', '场景根节点'],
      ...file.objects.filter(o => o.id !== id).map(o => [o.id, o.name ?? o.id] as [string, string])],
      parent => edit({ parent: parent || null })));
    panel.append(identity, transform);
    if (light) {
      const lamp = section('灯光', Lightbulb);
      lamp.append(swatch(light.color, color => edit({ light: { ...light, color } })),
        field('强度', numeric('强度', light.intensity, intensity => edit({ light: { ...light, intensity } }), 0)));
      if (light.type === 'sun') lamp.append(field('阴影', check('阴影', !!light.shadow, shadow => edit({ light: { ...light, shadow } }))));
      panel.append(lamp);
    }
    if (!['group', 'light', 'prefab', 'model'].includes(kind)) {
      const surface = section('材质', Palette);
      surface.append(options('着色', material?.shading ?? 'pbr', [['pbr', 'PBR · 物理'], ['npr', 'NPR · 卡通']],
        shading => edit({ material: { ...material, shading } })),
        swatch(material?.color ?? '#98bfce', color => edit({ material: { ...material, color } })));
      if (material?.shading !== 'npr') surface.append(
        slider('粗糙度', material?.roughness ?? 1, roughness => edit({ material: { ...material, roughness } })),
        slider('金属度', material?.metalness ?? 0, metalness => edit({ material: { ...material, metalness } })));
      panel.append(surface);
    }
    if (!obj.parent && !light) {
      const physics = section('刚体', Activity, check('启用刚体', !!body, on => edit({
        body: on ? { type: 'dynamic', shape: kind === 'sphere' || kind === 'cylinder' || kind === 'capsule' ? kind : 'box' } : null
      })));
      if (body) physics.append(
        options('类型', body.type, [['dynamic', '动态'], ['fixed', '静态'], ['kinematic', '运动学']], type => edit({ body: { ...body, type } })),
        options('碰撞体', body.shape, [['box', '盒体'], ['sphere', '球体'], ['capsule', '胶囊体'], ['cylinder', '圆柱体']],
          shape => edit({ body: { ...body, shape } })),
        field('质量 kg', numeric('质量', body.mass ?? 1, mass => edit({ body: { ...body, mass } }), 0.0001)),
        slider('弹性', body.restitution ?? 0.15, restitution => edit({ body: { ...body, restitution } })),
        slider('摩擦力', body.friction ?? 0.6, friction => edit({ body: { ...body, friction } }), Math.max(1, body.friction ?? 0)),
        field('触发器', check('触发器', !!body.sensor, sensor => edit({ body: { ...body, sensor } }))));
      panel.append(physics);
    }
    if (!light && kind !== 'group') {
      const detail = section('自动 LOD', Layers, check('自动 LOD', !!lod, on => edit({ lod: on ? { distances: [18, 32] } : null })));
      lod?.distances.forEach((d, i) => detail.append(field(`L${i + 1} · m`, numeric(`L${i + 1}`, d, n => {
        const distances = [...lod.distances];
        distances[i] = n;
        edit({ lod: { ...lod, distances } });
      }, 0.0001))));
      panel.append(detail);
    }
    if (info.animation?.clips.length) {
      const animation = section('骨骼动画', Bone);
      const { clips, bones, clip, time } = info.animation;
      const current = clips.findIndex(c => c.name === clip);
      animation.append(options<string>('片段', String(current), [['-1', '无'],
        ...clips.map((c, i) => [String(i), c.name || `Clip ${i}`] as [string, string])],
        n => edit({ animation: n === '-1' ? null : { clip: +n, repeat: true } })));
      if (current >= 0) animation.append(slider('时间', time, seconds => run({ op: 'animation.seek', id, seconds }), clips[current].duration));
      for (const bone of bones) animation.append(vector(bone.name.slice(0, 7) || `#${bone.index}`,
        bone.rotation.map(v => v * 180 / Math.PI) as XYZ, degrees => run({ op: 'animation.pose', id, bone: bone.index,
          rotation: degrees.map(v => v * Math.PI / 180) as XYZ })));
      panel.append(animation);
    }
    const metadata = section('对象信息', ChevronDown);
    metadata.append(field('ID', element('small', id, 'cut')), field('类型', element('small', obj.prefab ?? kind)));
    panel.append(metadata);
  }
  panel.querySelectorAll('input,select').forEach(el => (el as HTMLInputElement).disabled = runtime.state !== 'edit');
  panel.scrollTop = scroll;
}
