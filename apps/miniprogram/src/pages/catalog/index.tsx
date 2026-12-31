import { Button, Input, Text, View } from "@tarojs/components";
import Taro, { useDidShow } from "@tarojs/taro";
import { useRef, useState } from "react";
import { Empty, openShelf, ShelfTile } from "../../components/ui";
import {
  availableFlavorGroups,
  filterShelf,
  findBrandEntry,
  presentShelf,
  type BeanKind,
  type ShelfQuery,
  type ShelfRow,
} from "../../domain/brand-shelf";
import { readCatalogIntent } from "../../domain/catalog-intent";
import { loadSession } from "../../services/session";
import { api, type CatalogItem } from "../../services/api";

const kinds: Array<{ id: ShelfQuery["kind"]; label: string }> = [
  { id: "all", label: "全部" },
  { id: "blend", label: "拼配" },
  { id: "single", label: "单品" },
  { id: "blind_box", label: "盲盒" },
];

const offers: Array<{ id: ShelfQuery["offer"]; label: string }> = [
  { id: "all", label: "全部状态" },
  { id: "sellable", label: "在售" },
  { id: "menu_unmapped", label: "未开售" },
  { id: "candidate", label: "选品中" },
];

export default function CatalogPage() {
  const [rows, setRows] = useState<ShelfRow[]>(() => presentShelf([], loadSession()?.account ?? null));
  const [draft, setDraft] = useState("");
  const [query, setQuery] = useState<ShelfQuery>({ kind: "all", offer: "all", flavor: "", group: "", q: "" });
  const [picked, setPicked] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(true);
  const [showFilters, setShowFilters] = useState(false);

  const request = useRef(0);
  function load(text: string) {
    const id = ++request.current;
    setLoading(true);
    setRows(presentShelf([], loadSession()?.account ?? null));
    setError("");
    const q = text.trim();
    void api<{ items: CatalogItem[] }>(
      `/api/mp/v1/catalog/products?limit=50${q ? `&q=${encodeURIComponent(q)}` : ""}`,
      { auth: false },
    ).then((value) => {
      if (id !== request.current) return;
      setRows(presentShelf(value.items, loadSession()?.account ?? null));
    }).catch((cause: unknown) => {
      if (id !== request.current) return;
      setRows(presentShelf([], loadSession()?.account ?? null));
      setError(cause instanceof Error ? cause.message : "目录暂时无法读取");
    }).finally(() => { if (id === request.current) setLoading(false); });
  }

  useDidShow(() => {
    const stored = Taro.getStorageSync("mp-catalog-intent-v1");
    if (typeof stored === "string" && stored) {
      Taro.removeStorageSync("mp-catalog-intent-v1");
      const intent = readCatalogIntent(stored);
      setDraft("");
      setQuery({ kind: "all", offer: "all", group: "", ...intent, q: "", flavor: "" });
      setShowFilters(!!intent && (intent.offer !== "all" || !!intent.group));
      setNotice("");
      load("");
      return;
    }
    load(query.q);
  });

  function reset() {
    setDraft("");
    setQuery({ kind: "all", offer: "all", group: "", flavor: "", q: "" });
    setNotice("");
    setShowFilters(false);
    load("");
  }

  const visible = filterShelf(rows, query);
  const groups = availableFlavorGroups(rows);
  const flavors = groups.find((group) => group.id === query.group)?.flavors ?? [];

  function toggle(id: string) {
    setNotice("");
    if (picked.includes(id)) setPicked(picked.filter(item => item !== id));
    else if (picked.length >= 2) setNotice("一次只对比两款，请先取消一款。");
    else setPicked([...picked, id]);
  }

  function compare() {
    if (picked.length !== 2) return;
    void Taro.navigateTo({ url: `/pages/compare/index?ids=${picked.map(encodeURIComponent).join(",")}` });
  }

  return (
    <View className="page catalog-page">
      <View className="catalog-heading">
        <Text className="catalog-title">找到你的风味。</Text>
        <Text className="catalog-intro">按产地、烘焙程度或风味选豆。</Text>
      </View>
      <View className="search-row">
        <Input
          className="search-input"
          value={draft}
          confirmType="search" placeholder="搜索豆名、产地、风味"
          onInput={(event) => setDraft(event.detail.value)}
          onConfirm={() => {
            setQuery((current) => ({ ...current, q: draft.trim() }));
            void load(draft);
          }}
        />
        <Button className="search-go" onClick={() => {
          setQuery((current) => ({ ...current, q: draft.trim() }));
          void load(draft);
        }}>搜索</Button>
      </View>
      <View className="chips">
        {kinds.map((item) => (
          <Button key={item.id} className={query.kind === item.id ? "chip on" : "chip"} onClick={() => setQuery((current) => ({ ...current, kind: item.id as BeanKind | "all" }))}>{item.label}</Button>
        ))}
      </View>
      <View className="catalog-options">
        <Button className="filter-toggle" onClick={() => setShowFilters(old => !old)}>
        {showFilters ? "− 收起筛选" : "＋ 风味与在售状态"}{query.offer !== "all" || query.group || query.flavor ? "（已筛选）" : ""}
      </Button>
        <Button className="collection-link" onClick={reset}>重置</Button>
      </View>
      {showFilters ? <View className="advanced-filters">
      <View className="chips">
        {offers.map((item) => (
          <Button key={item.id} className={query.offer === item.id ? "chip on" : "chip"} onClick={() => setQuery((current) => ({ ...current, offer: item.id }))}>{item.label}</Button>
        ))}
      </View>
      <Text className="eyebrow">已记录风味</Text>
      <View className="chips">
        <Button className={query.group === "" ? "chip on" : "chip"} onClick={() => setQuery((current) => ({ ...current, group: "", flavor: "" }))}>全部</Button>
        {groups.map((group) => (
          <Button key={group.id} className={query.group === group.id ? "chip on" : "chip"} onClick={() => setQuery((current) => ({ ...current, group: group.id, flavor: "" }))}>{group.label}</Button>
        ))}
      </View>
      {flavors.length > 0 ? (
        <View className="chips">
          {flavors.map((flavor) => (
            <Button key={flavor} className={query.flavor === flavor ? "chip on" : "chip"} onClick={() => setQuery((current) => ({ ...current, flavor: current.flavor === flavor ? "" : flavor }))}>{flavor}</Button>
          ))}
        </View>
      ) : null}
      </View> : null}
      <View className="catalog-meta">
        <Text className="muted">{loading ? "正在核对店铺目录…" : `${visible.length} 支`}</Text>
        <Text className="muted">已选 {picked.length}/2</Text>
      </View>
      {error ? <Text className="error" onClick={() => load(query.q)}>暂时无法核对库存，仅展示豆单。点击重试。</Text> : null}

      {!loading && visible.length === 0 ? <Empty title="没有符合的豆" body="清空筛选后再看。" /> : null}
      <View className="tile-grid">
        {visible.map(row => <ShelfTile key={row.id} row={row} unverified={!!error || loading}
          onClick={() => Taro.navigateTo({ url: openShelf(row) })}
          picked={picked.includes(row.id)} onCompare={findBrandEntry(row.id) ? () => toggle(row.id) : undefined} />)}
      </View>
      {picked.length ? <View className="catalog-compare-dock">
        {notice ? <Text className="warning">{notice}</Text> : null}
        <View className="catalog-meta">
          <Text className="picked-names">{picked.map(id => rows.find(row => row.id === id)?.name ?? "已选咖啡").join("  /  ")}</Text>
          <Button className="collection-link" onClick={() => {setPicked([]); setNotice("");}}>清空</Button>
        </View>
        <Button className="btn" disabled={picked.length !== 2} onClick={compare}>
          {picked.length === 2 ? "对比这两支" : "再选一款即可对比"}
        </Button>
      </View> : null}
    </View>
  );
}
