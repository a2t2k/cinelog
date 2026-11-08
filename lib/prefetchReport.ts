// 감성 리포트 미리 분석 (클라이언트 전용)
// 사용자가 작품을 클릭하기 전에 /api/report 를 호출해 서버 캐시를 채워둠 → 클릭 시 바로 표시
// 한 번에 하나씩만 요청 (분석 서버 과부하 방지), 마우스를 올린 작품은 대기열 맨 앞으로

type Item = { id: string; mediaType: "movie" | "tv" };

const requested = new Set<string>(); // 이번 세션에 이미 요청한 작품
const queue: Item[] = [];
let running = false;

const keyOf = (it: Item) => `${it.mediaType}-${it.id}`;

export function prefetchReport(item: Item, priority = false) {
  const key = keyOf(item);
  if (requested.has(key)) {
    // 아직 대기 중인 작품에 마우스를 올리면 맨 앞으로 당김
    const idx = queue.findIndex((q) => keyOf(q) === key);
    if (priority && idx > 0) queue.unshift(...queue.splice(idx, 1));
    return;
  }
  requested.add(key);
  if (priority) queue.unshift(item);
  else queue.push(item);
  void runQueue();
}

export function prefetchReports(items: Item[]) {
  items.forEach((it) => prefetchReport(it));
}

async function runQueue() {
  if (running) return;
  running = true;
  while (queue.length > 0) {
    const it = queue.shift()!;
    try {
      const res = await fetch(`/api/report?id=${it.id}&type=${it.mediaType}`);
      if (!res.ok) requested.delete(keyOf(it)); // 실패하면 다음에 다시 시도할 수 있게
    } catch {
      requested.delete(keyOf(it));
    }
  }
  running = false;
}
