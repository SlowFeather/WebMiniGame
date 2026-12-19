import { dimension, storyDimension, type Kind, type StoryPage } from './story';
import { floorNames, roomMechanics } from './rooms';
import { defaultDuet, makeRibbon } from './lightline';

export type Progression = {
  label: string;
  mode: Kind;
  dimension: number;
  storyDimension: number;
  challenge: number;
  additions: string[];
};

const modeNames: Record<Kind, string> = {
  current: '潮流冲刺',
  undertow: '换相冲刺',
  ribbon: '逐光滑行',
  duet: '双光合流',
  shoal: '星潮相吸',
  maze: '星光迷宫',
  weave: '拨动织网',
  knot: '解开结',
  unwind: '回旋潮盘',
  breath: '潮汐节拍',
  table: '盛住星雨',
  island: '折纸岛',
  prism: '四维棱镜',
  carry: '月台归物',
  ledger: '分装月光',
  crossing: '晴雨街区',
  loom: '线轴网络',
  album: '记忆天气',
  score: '雨量算术',
  mirror: '镜像同行',
  street: '自由选门',
  calendar: '时间日程'
};

const dimensionNames: Record<number, string> = {
  1: '一维方向',
  2: '二维平面',
  3: '三维空间',
  4: '四维投影'
};

function expansion(page: StoryPage) {
  const rank = page.challenge;
  switch (page.mode) {
    case 'current': return `穿过 ${22 + rank * 9} 道渐次合拢的潮门`;
    case 'undertow': return `辨认 ${22 + rank * 9} 道潮汐与回声的门`;
    case 'ribbon': return `贴着金线游过 ${makeRibbon(rank, page.ribbon).pins.length - 1} 段潮弯，借引力收拢微光`;
    case 'duet': return `交换两粒光的步幅，依次点亮 ${(page.duet ?? defaultDuet).marks.length} 对印记`;
    case 'shoal': return `在 ${22 + rank * 3} 颗游星间收集 ${9 + rank * 4} 束微光`;
    case 'maze': return `${9 + rank * 2}×${9 + rank * 2} 格迷宫，星光目标最多 ${Math.min(5, rank - 1)} 颗`;
    case 'weave': return `${rank <= 2 ? 3 : rank <= 4 ? 4 : 5}×${rank <= 2 ? 3 : rank <= 4 ? 4 : 5} 格织网`;
    case 'knot': return `${2 + rank} 个连续解结环`;
    case 'unwind': return `${page.wheel?.gaps.length ?? 3 + Math.floor(rank / 3)} 圈会转动的潮道，借桥换轨，解开星结`;
    case 'breath': return `听见 ${4 + rank * 2} 次雨钟回声，拍子会逐渐移位`;
    case 'table': return `${6 + rank * 3} 片星屑依次落入碗中`;
    case 'island': return `${4 + Math.floor(rank / 2)}×${4 + Math.floor(rank / 2)} 格折纸岛`;
    case 'prism': return `四条投影轴上的 ${4 + rank * 2} 个回声`;
    case 'carry': {
      const kinds = roomMechanics(page.room?.join('') ?? '');
      return kinds.length ? kinds.map(kind => floorNames[kind]).join('；') : '将遗落的物件推入金环';
    }
    case 'ledger': return `${5 + rank} 份月光，三枚信封`;
    case 'crossing': {
      const width = rank <= 2 ? 9 : rank <= 5 ? 11 : 13;
      return `${width}×${width} 格街区，${page.stops?.length ?? 2} 个晴雨站点`;
    }
    case 'loom': return `${Math.min(9, 3 + rank)}×${Math.min(9, 3 + rank)} 格线轴网络`;
    case 'album': return `${page.stops?.length ?? 2} 段按序复原的晴雨记忆`;
    case 'score': {
      const width = 4 + Math.floor(rank * 0.68);
      return `${width}×${width} 格雨量谱`;
    }
    case 'mirror': return `${rank <= 2 ? 7 : rank <= 5 ? 9 : 11}×${rank <= 2 ? 7 : rank <= 5 ? 9 : 11} 格双人镜像迷宫`;
    case 'street': return `${page.houses?.length ?? 0} 扇可自由排序探索的门`;
    case 'calendar': return `${rank < 3 ? 4 : rank < 5 ? 5 : rank < 7 ? 6 : 7} 天时间表`;
  }
}

export function progressionFor(page: StoryPage, index: number, sequence: readonly StoryPage[]): Progression {
  const firstMode = sequence.findIndex(entry => entry.mode === page.mode);
  const firstDimension = sequence.findIndex(entry => dimension(entry.mode) === dimension(page.mode));
  const worldDimension = storyDimension(page);
  const firstStoryDimension = sequence.findIndex(entry => storyDimension(entry) === worldDimension);
  const additions: string[] = [];
  if (firstMode === index) additions.push(`新玩法：${modeNames[page.mode]}`);
  additions.push(expansion(page));
  if (firstDimension === index) additions.push(`视角扩展：${dimensionNames[dimension(page.mode)]}`);
  if (firstStoryDimension === index && index > 0)
    additions.push(`故事视野展开：${dimensionNames[worldDimension]}`);
  if (page.quest) additions.push(`连续任务：${page.quest.step}/${page.quest.count} · ${page.quest.title}`);
  if (page.houses) additions.push(`自由探索：${page.houses.length} 扇门，顺序由玩家决定`);
  const address = page.address;
  if (address) {
    const street = sequence.find(entry => entry.id === address.street);
    if (street) additions.push(`支线回访：完成后返回「${street.title}」`);
  }
  if (page.source) additions.push('记忆映射：把已发生的晴雨带入本关');
  return {
    label: `${modeNames[page.mode]} · ${dimensionNames[dimension(page.mode)]}`,
    mode: page.mode,
    dimension: dimension(page.mode),
    storyDimension: worldDimension,
    challenge: page.challenge,
    additions
  };
}

export function modeLabel(mode: Kind) {
  return modeNames[mode];
}
