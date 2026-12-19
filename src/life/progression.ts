import { dimension, type Kind, type StoryPage } from './story';

export type Progression = {
  label: string;
  mode: Kind;
  dimension: number;
  challenge: number;
  additions: string[];
};

const modeNames: Record<Kind, string> = {
  current: '潮流冲刺',
  shoal: '大鱼吃小鱼',
  maze: '星光迷宫',
  weave: '拨动织网',
  knot: '解开结',
  breath: '节拍呼吸',
  table: '接住食物',
  island: '折纸岛',
  prism: '四维棱镜',
  carry: '搬运与碰撞',
  ledger: '信封账本',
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

function expansion(page: Pick<StoryPage, 'mode' | 'challenge' | 'stops' | 'houses'>) {
  const rank = page.challenge;
  switch (page.mode) {
    case 'current': return `潮门 ${22 + rank * 9} 道，门距 ${118 - rank * 6} tick`;
    case 'shoal': return `吞食目标 ${9 + rank * 4} 个，鱼群 ${22 + rank * 3} 条`;
    case 'maze': return `${9 + rank * 2}×${9 + rank * 2} 格迷宫，星光目标最多 ${Math.min(5, rank - 1)} 颗`;
    case 'weave': return `${rank <= 2 ? 3 : rank <= 4 ? 4 : 5}×${rank <= 2 ? 3 : rank <= 4 ? 4 : 5} 格织网`;
    case 'knot': return `${2 + rank} 个连续解结环`;
    case 'breath': return `${4 + rank * 2} 次节拍回应，周期 ${144 - rank * 7} tick`;
    case 'table': return `${6 + rank * 3} 份食物，投放间隔 ${152 - rank * 10} tick`;
    case 'island': return `${4 + Math.floor(rank / 2)}×${4 + Math.floor(rank / 2)} 格折纸岛`;
    case 'prism': return `四条投影轴上的 ${4 + rank * 2} 个回声`;
    case 'carry': return `第 ${Math.min(rank, 6)} 种箱子谜题房间`;
    case 'ledger': return `${5 + rank} 张收支单`;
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
  const additions: string[] = [];
  if (firstMode === index) additions.push(`新玩法：${modeNames[page.mode]}`);
  additions.push(expansion(page));
  if (firstDimension === index) additions.push(`视角扩展：${dimensionNames[dimension(page.mode)]}`);
  if (page.quest) additions.push(`连续任务：${page.quest.step}/${page.quest.count} · ${page.quest.title}`);
  if (page.houses) additions.push(`自由探索：${page.houses.length} 扇门，顺序由玩家决定`);
  if (page.address) additions.push(`支线回访：完成后返回 ${page.address.street}`);
  if (page.source) additions.push('记忆映射：把已发生的晴雨带入本关');
  return {
    label: `${modeNames[page.mode]} · ${dimensionNames[dimension(page.mode)]}`,
    mode: page.mode,
    dimension: dimension(page.mode),
    challenge: page.challenge,
    additions
  };
}

export function modeLabel(mode: Kind) {
  return modeNames[mode];
}
