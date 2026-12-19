import { z } from 'zod';
import { itinerary } from './crossing';
import { roomLayout } from './rooms';
import { parseRoom } from './household';

export const kind = z.enum(['current', 'undertow', 'shoal', 'maze', 'weave', 'knot', 'breath', 'table', 'island', 'prism', 'carry', 'ledger', 'crossing', 'loom', 'album', 'score', 'mirror', 'street', 'calendar']);
export type Kind = z.infer<typeof kind>;
export const pageSchema = z.strictObject({
  id: z.string().regex(/^[a-z][a-z0-9-]{0,40}$/),
  title: z.string().min(1).max(16),
  mode: kind,
  line: z.string().min(1).max(95),
  challenge: z.int().min(1).max(8),
  room: roomLayout.optional(),
  stops: itinerary.optional(),
  source: z.string().regex(/^[a-z][a-z0-9-]{0,40}$/).optional()
});
const branchSchema = z.strictObject({
  chapter: pageSchema.shape.id, mode: kind, challenge: pageSchema.shape.challenge,
  title: pageSchema.shape.title, line: pageSchema.shape.line
});
export type Page = z.infer<typeof pageSchema> & {
  alternate?: z.infer<typeof branchSchema>;
  quest?: { id: string; title: string; step: number; count: number };
  houses?: { id: string; name: string; start: string; end: string; letter: string }[];
  address?: { street: string; house: number };
};
export type Chapter = {
  id: string;
  title: string;
  age: string;
  pages: Page[];
  choice?: [string, string, string];
};
type Scene = [string, Kind, string, number];
function chapter(id: string, title: string, age: string, scenes: Scene[], choice?: Chapter['choice']): Chapter {
  return { id, title, age, choice, pages: scenes.map(([name, mode, line, challenge], i) =>
    ({ id: `${id}-${i + 1}`, title: name, mode, line, challenge })) };
}

// Each page is an independent save point. IDs must remain stable when extending the story.
const outline: Chapter[] = [
  chapter('tide', '一粒向光', '微光 · 一维点', [
    ['一线微光', 'current', '在一维的潮道里，我只是一点向光奔跑的线。', 1],
    ['逆流', 'undertow', '无数相似的光点在回声中追来，海壁一收一放，只给前方留下一线光。', 2],
    ['潮汐门', 'current', '潮门一扇扇合拢。我学会在它们闭上以前换向，像把自己折成一线。', 3],
    ['狭海', 'undertow', '穿过最后一道潮门，狭海在两束光相遇时展开。远处有一轮未开口的月，沿着我的方向发光。', 4]
  ]),
  chapter('sea', '无岸之海', '潮汐深处', [
    ['第二个方向', 'shoal', '线松开了。我第一次可以去别处。', 1],
    ['比我更小的星', 'table', '有些星光落进我的影子，有些却想把我藏进更深的夜里。', 2],
    ['漂泊的月亮', 'shoal', '最亮的那一颗，在潮水尽头等我。', 3],
    ['相认', 'mirror', '靠近时，海忽然有了边。', 4]
  ]),
  chapter('union', '月心', '相遇', [
    ['壳的背面', 'maze', '月亮里面，是一座没开灯的城。', 1],
    ['回廊', 'weave', '每碰上一面墙，墙的另一边就有人应答。', 2],
    ['两扇窗', 'maze', '一扇窗收留了昨天，另一扇留给明天。', 3],
    ['合页', 'score', '两条路在这里，第一次用了同一个句号。', 4]
  ]),
  chapter('seed', '小小织机', '线团初醒', [
    ['分成两半', 'weave', '睡醒时我成了两个。再睡一觉，成了四个。', 1],
    ['红线', 'knot', '隔着万千层潮汐，你用光穿针，我在丝线之间学着织好自己。', 2],
    ['第一座桥', 'maze', '一根线从我手边通往你的四季。', 4],
    ['小鼓', 'breath', '我的小鼓，终于追上了你的拍子。', 1]
  ]),
  chapter('thread', '绕行', '回声潮汐', [
    ['浮岛', 'shoal', '你的笑声落进来，我试着用脚去接。', 3],
    ['潮河打结', 'knot', '我沿着光河翻面，河流忽然绕成了结。', 1],
    ['慢一点', 'mirror', '我不再扯它。轻轻一转，整个世界跟着让路。', 2],
    ['解开的海', 'knot', '最后一个结松开了。你的肩膀终于落下，像一场拖了很久的雨。', 3]
  ]),
  chapter('birth', '第一场雨', '潮线之外', [
    ['门外', 'breath', '潮水向两侧退开，门外的天空第一次露出没有名字的颜色。', 2],
    ['破晓', 'current', '所有的路突然朝向同一束光。', 3],
    ['天窗回响', 'breath', '一声回音落进屋檐，整片雨海都转过身来听。', 3],
    ['小名', 'weave', '“叫小满吧。你是沿着那场雨来的，刚好带了一把伞。”', 2]
  ]),
  chapter('taste', '一勺春天', '六个月', [
    ['米糊', 'table', '白色的月亮坐在勺子里，吹凉了才肯来。', 1],
    ['南瓜钟', 'score', '黄色是甜的。绿色，我决定明天再喜欢。', 2],
    ['一地星星', 'table', '我推翻了整碗夜空。你笑着把星星捡起来。', 3],
    ['第一步', 'island', '地板像一张折起来的纸。走一步，就多出一条路。', 1]
  ]),
  chapter('yard', '借来的翅膀', '幼年', [
    ['窗台', 'maze', '家里的伞铺很小，屋顶却装得下整片天。', 2],
    ['纸船', 'weave', '阿禾说，纸船的帆可以用作业本做。', 3],
    ['雨巷', 'island', '船掉进水沟。阿禾攥着我的袖口，一路追到桥下。', 3],
    ['走失', 'maze', '我在集市走丢过一次。红伞是回家的路标。', 4]
  ], ['阿禾搬来一张凳子。我们在屋顶搭什么？', '一艘去海边的船', '一座看雨的塔']),
  chapter('school', '纸做的岛', '小学', [
    ['一年级', 'island', '新书包比我宽。你在内袋缝进了我的名字。', 2],
    ['同桌', 'weave', '阿禾在桌子上画了条线，后来把它画成了桥。', 3],
    ['放学铃', 'island', '雨从操场的这头追到那头，校门口有一把红伞。', 4],
    ['交换日记', 'maze', '纸条在课桌下绕了一圈，回来时多了一幅海。', 5]
  ]),
  chapter('voice', '空椅子', '十二岁', [
    ['起哄', 'island', '他们把阿禾的椅子搬上了楼顶，说只是玩笑。', 3],
    ['沉默的走廊', 'maze', '我也跟着笑了一下。那一声在走廊里留了很久。', 5],
    ['留下证据', 'weave', '日期，地点，谁看见过。我们把纸条一张张拼回来。', 4],
    ['两个人的声音', 'carry', '老师陪我们把椅子搬回来。阿禾说：“我想自己选座位。”', 1]
  ], ['明天上学，阿禾希望我陪着。', '一起去见老师', '一起给家里写信']),
  chapter('high', '凌晨五点半', '高中', [
    ['倒计时', 'island', '黑板右上角的数字每天掉一片，窗外的树也一样。', 4],
    ['晚自习', 'weave', '做错的题会回来。错过的最后一班车不会。', 4],
    ['操场风', 'breath', '闭上眼，风把那一百张卷子吹得像海浪一样。', 4],
    ['家长会', 'island', '你手上沾着不褪色的红漆。我第一次想替你撑伞。', 5]
  ]),
  chapter('exam', '六月的门', '高考', [
    ['准考证', 'maze', '一张薄薄的纸，怎么装得下这么远的路。', 5],
    ['答题卡', 'weave', '铅笔沙沙响。窗外有人把蝉声调得太大。', 5],
    ['收卷', 'breath', '最后一声铃落下时，我没有想象中那样轻。', 4],
    ['志愿表', 'island', '地图摊在饭桌上。你把离家最远的角也压平了。', 4]
  ], ['录取通知书要寄到哪里？', '去海边读建筑', '留在城里学修复']),
  chapter('campus', '远方的邮编', '大学', [
    ['寝室', 'carry', '上铺的第一夜，翻一个身就有一艘船靠岸。', 2],
    ['旧录音机', 'weave', '林澈递给我一截磁带，里面全是下雨的声音。', 5],
    ['兼职', 'table', '我端过一百份早餐，才攒够回家的车票。', 4],
    ['毕业展', 'island', '伞骨搭成了一座桥。你站在桥底，抬头看了很久。', 5]
  ]),
  chapter('debt', '借来的明天', '二十三岁', [
    ['合同', 'ledger', '助学贷款的还款通知，比第一份工资先到。', 1],
    ['利息', 'knot', '每绕完一个月，欠条又长出细细的一截。', 4],
    ['房租', 'ledger', '一份工资切成几块，月底那块总是最薄。', 5],
    ['余款', 'island', '我给你打了电话，说新房间能晒到太阳。', 5]
  ], ['年终奖够做一件事。', '先还掉一笔贷款', '买两张回家的车票']),
  chapter('work', '玻璃蜂巢', '工作', [
    ['早高峰', 'current', '那一刻我才想起来，很久以前，我也这样游过。', 5],
    ['工位', 'carry', '格子间里，人人都在给别人的楼画窗。', 3],
    ['无尽校对', 'weave', '第十七版的图纸，又改回了第一版。', 6],
    ['关灯的人', 'breath', '林澈在电话里说：“今晚的雨，听起来很像你家。”', 5]
  ]),
  chapter('vows', '伞下两人', '结婚', [
    ['同路', 'island', '林澈从对街走来。我的伞，第一次有一半不属于我。', 4],
    ['搬家', 'carry', '两个人的东西，一间屋子，转角总要有人退一步。', 5],
    ['戒指', 'knot', '我们不用打死结。线的两头都留在手心里。', 4],
    ['喜宴', 'table', '你没舍得穿新鞋，倒把每桌的花都摆好了。', 5]
  ]),
  chapter('daughter', '另一粒光', '伞下的新星', [
    ['两道线', 'shoal', '宇宙里多出一粒小小的光。我忽然想起那片海。', 5],
    ['陪伴', 'breath', '林澈握紧了我的手。我们一起数到下一次潮汐回响。', 5],
    ['黎明三点', 'island', '女儿的第一声回响，把我从被伞庇护的人变成了撑伞的人。', 5],
    ['轮班', 'table', '一只装着月色的小瓶，几块手绢，半碗凉掉的星河。夜晚被分成了许多小块。', 6]
  ], ['给女儿留下的第一段录音。', '家门口的雨声', '我们两个人的歌']),
  chapter('home', '平常的一天', '中年', [
    ['钥匙', 'ledger', '房贷的期限很长，孩子长大只用了几次换鞋。', 6],
    ['家长会', 'maze', '这一次，我坐在了教室最后一排。', 6],
    ['修伞', 'weave', '你说眼睛看不清了。红线在针眼外绕了三圈。', 6],
    ['最后一班车', 'current', '我赶回去时，伞铺的招牌已经卸下了一半。', 6]
  ]),
  chapter('autumn', '把时间缝回去', '照护', [
    ['病房', 'carry', '你问我几年级了。我把椅子搬近了一些。', 4],
    ['老磁带', 'knot', '我找到了那盘磁带。这一次，换我放给你听。', 5],
    ['小满', 'breath', '雨声响起来，你忽然又叫出了我的小名。', 5],
    ['一把空伞', 'island', '回家那天，伞下只剩下我和你的影子。', 6]
  ]),
  chapter('winter', '慢下来的钟', '晚年', [
    ['退休', 'calendar', '不用赶车的第一个早晨，我还是五点半醒来。', 4],
    ['旧友', 'maze', '阿禾寄来一张明信片。背面，那座桥终于画完了。', 6],
    ['针脚', 'weave', '我把最后一把伞补好，放在女儿家门口。', 5],
    ['散步', 'breath', '林澈等了我好一会儿。我说，别走太快。', 3]
  ]),
  chapter('stone', '无字碑', '告别', [
    ['回家', 'carry', '所有房间的东西，今天可以一件一件归位了。', 6],
    ['落叶', 'shoal', '每片叶子里，都是我曾经叫过的一个名字。', 4],
    ['墓园', 'island', '女儿把伞靠在我的墓碑旁。她说，怕我淋雨。', 3],
    ['最后一针', 'knot', '线从手里滑了出去。奇怪，这次它没有断。', 2]
  ]),
  chapter('echo', '洄声', '时间之外', [
    ['第四个方向', 'prism', '如果昨天和明天，只隔着一面看不见的墙。', 1],
    ['同一场雨', 'mirror', '我在伞下看见年幼的你，也看见白发的女儿。', 2],
    ['来回', 'maze', '一粒光从海的另一边游来。我把线递了过去。', 3],
    ['仍在这里', 'prism', '那时我以为自己只有一个方向。原来，每一步都在回响。', 4]
  ])
];

const steps = z.array(z.tuple([pageSchema.shape.id, kind, pageSchema.shape.challenge,
  pageSchema.shape.title, pageSchema.shape.line])).min(2).max(24);
export const directorSchema = z.strictObject({
  version: z.literal(1),
  edits: z.array(z.discriminatedUnion('op', [
    z.strictObject({ op: z.literal('page.patch'), id: pageSchema.shape.id,
      patch: pageSchema.omit({ id: true }).partial() }),
    z.strictObject({ op: z.literal('page.insert'), before: pageSchema.shape.id, page: pageSchema }),
    z.strictObject({ op: z.literal('page.branch'), id: pageSchema.shape.id, alternate: branchSchema }),
    z.strictObject({ op: z.literal('quest.insert'), before: pageSchema.shape.id, id: pageSchema.shape.id,
      title: pageSchema.shape.title, steps }),
    z.strictObject({ op: z.literal('street.insert'), before: pageSchema.shape.id, id: pageSchema.shape.id,
      title: pageSchema.shape.title, line: pageSchema.shape.line,
      houses: z.array(z.strictObject({ id: pageSchema.shape.id, name: z.string().min(1).max(7),
        letter: pageSchema.shape.line, steps })).min(2).max(6) }),
    z.strictObject({ op: z.literal('chapter.choice'), id: pageSchema.shape.id,
      choice: z.tuple([z.string().min(1).max(60), z.string().min(1).max(24), z.string().min(1).max(24)]) })
  ])).max(2000)
});

export function direct(input: unknown) {
  const { edits } = directorSchema.parse(input);
  const books = structuredClone(outline);
  const existing = new Set(books.flatMap(book => book.pages.map(p => p.id)));
  const quests = new Set<string>();
  for (const edit of edits) {
    if (edit.op === 'chapter.choice') {
      const book = books.find(b => b.id === edit.id);
      if (!book) throw Error(`Unknown chapter ${edit.id}`);
      book.choice = edit.choice;
      continue;
    }
    const id = 'before' in edit ? edit.before : edit.id;
    const book = books.find(b => b.pages.some(p => p.id === id));
    if (!book) throw Error(`Unknown page ${id}`);
    const i = book.pages.findIndex(p => p.id === id);
    if (edit.op === 'page.branch') {
      if (book.pages[i].alternate) throw Error(`Duplicate branch ${edit.id}`);
      book.pages[i].alternate = edit.alternate;
    } else if (edit.op === 'page.patch') Object.assign(book.pages[i], edit.patch);
    else {
      const anchor = book.pages[i];
      if (anchor.address || anchor.quest && anchor.quest.step !== 1) throw Error(`Cannot split quest before ${id}`);
      function quest(id: string, title: string, entries: z.infer<typeof steps>): Page[] {
        if (quests.has(id)) throw Error(`Duplicate quest ${id}`);
        quests.add(id);
        return entries.map(([key, mode, challenge, titleOfStep, line], k) => ({
          id: pageSchema.shape.id.parse(`${id}-${key}`), mode, challenge, title: titleOfStep, line,
          quest: { id, title, step: k + 1, count: entries.length }
        }));
      }
      let added: Page[];
      if (edit.op === 'street.insert') {
        const houses: NonNullable<Page['houses']> = [];
        added = [{ id: edit.id, title: edit.title, line: edit.line, mode: 'street', challenge: 1, houses }];
        edit.houses.forEach(({ id, name, letter, steps }, house) => {
          const chain = quest(`${edit.id}-${id}`, name, steps);
          houses.push({ id, name, letter, start: chain[0].id, end: chain[chain.length - 1].id });
          for (const task of chain) added.push({ ...task, address: { street: edit.id, house } });
        });
      } else added = edit.op === 'page.insert' ? [edit.page] : quest(edit.id, edit.title, edit.steps);
      for (const page of added) {
        if (existing.has(page.id)) throw Error(`Duplicate page ${page.id}`);
        existing.add(page.id);
        if (existing.size > 4096) throw Error('Too many pages');
      }
      book.pages.splice(i, 0, ...added);
    }
  }
  const visited = new Map<string, Page>();
  const albumSources = new Set(books.flatMap(book =>
    book.pages.filter(page => page.mode === 'album' && page.source).map(page => page.source!)));
  for (const book of books) for (const page of book.pages) {
    if (page.room) {
      if (page.mode !== 'carry' && page.alternate?.mode !== 'carry') throw Error(`No load to carry in ${page.id}`);
      parseRoom(page.room);
    }
    if ((page.mode === 'street') !== !!page.houses || page.alternate?.mode === 'street' || page.houses && page.alternate)
      throw Error(`Use street.insert for ${page.id}`);
    if (page.alternate) {
      const earlier = books.slice(0, books.indexOf(book));
      if (!earlier.some(b => b.id === page.alternate!.chapter && b.choice))
        throw Error(`Missing earlier choice for ${page.id}`);
      if (page.mode === 'album' || page.alternate.mode === 'album' || albumSources.has(page.id))
        throw Error(`Memory sources cannot branch: ${page.id}`);
    }
    if (page.mode === 'album') {
      const source = visited.get(page.source ?? '');
      if (source?.mode !== 'crossing' || !source.stops) throw Error(`Missing earlier crossing for ${page.id}`);
      page.stops = source.stops;
    }
    visited.set(page.id, page);
  }
  return books;
}
export const baseOrder = outline.flatMap(c => c.pages.map(p => p.id));
export const chapters = direct(require('./director.json'));
export const pages = chapters.flatMap((book, chapter) => book.pages.map((page, part) => ({
  ...page, chapter, part, choice: part === book.pages.length - 1 ? book.choice : undefined
})));
export type StoryPage = typeof pages[number];
export function resolvePage(page: StoryPage, decisions: Record<string, number>): StoryPage {
  if (!page.alternate || decisions[page.alternate.chapter] !== 1) return page;
  const { title, line, mode, challenge } = page.alternate;
  return { ...page, title, line, mode, challenge };
}
export function dimension(mode: Kind) {
  return ['current', 'undertow'].includes(mode) ? 1 :
    ['island', 'carry', 'crossing'].includes(mode) ? 3 : mode === 'prism' ? 4 : 2;
}

export function storyDimension(page: Pick<StoryPage, 'chapter'>) {
  if (page.chapter === 0) return 1;
  if (page.chapter === chapters.length - 1) return 4;
  return page.chapter < 5 ? 2 : 3;
}
