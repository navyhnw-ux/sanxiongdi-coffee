import { Button, Input, Text, View } from "@tarojs/components";
import Taro, { useDidShow } from "@tarojs/taro";
import { useState } from "react";
import { Empty, openShelf, PageHeading, ShelfLine } from "../../components/ui";
import {
  availableFlavorGroups,
  filterShelf,
  presentShelf,
  type BeanKind,
  type ServerCatalogItem,
  type ShelfQuery,
  type ShelfRow,
} from "../../domain/brand-shelf";
import { readCatalogIntent } from "../../domain/catalog-intent";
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
  const [rows, setRows] = useState<ShelfRow[]>(() => presentShelf([]));
  const [draft, setDraft] = useState("");
  const [query, setQuery] = useState<ShelfQuery>({ kind: "all", offer: "all", flavor: "", group: "", q: "" });
  const [picked, setPicked] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(true);

  function load(text: string) {
    setLoading(true);
    setError("");
    const q = text.trim();
    void api<{ items: CatalogItem[] }>(
      `/api/mp/v1/catalog/products?limit=50${q ? `&q=${encodeURIComponent(q)}` : ""}`,
      { auth: false },
    ).then((value) => {
      const items: ServerCatalogItem[] = value.items.map((item) => ({
        productId: item.productId,
        name: item.name,
        nameEn: item.nameEn,
        bakeLevel: item.bakeLevel,
        priceFromText: item.priceFromText,
      }));
      setRows(presentShelf(items));
    }).catch((cause: unknown) => {
      setRows(presentShelf([]));
      setError(cause instanceof Error ? cause.message : "目录暂时无法读取");
    }).finally(() => setLoading(false));
  }

  useDidShow(() => {
    const stored = Taro.getStorageSync("mp-catalog-intent-v1");
    if (typeof stored === "string" && stored) {
      Taro.removeStorageSync("mp-catalog-intent-v1");
      const intent = readCatalogIntent(stored);
      if (intent) setQuery((current) => ({ ...current, ...intent, flavor: "" }));
    }
    load(draft);
  });

  const visible = filterShelf(rows, query);
  const groups = availableFlavorGroups(rows);
  const flavors = groups.find((group) => group.id === query.group)?.flavors ?? [];

  function toggle(id: string) {
    setNotice("");
    setPicked((current) => {
      if (current.includes(id)) return current.filter((item) => item !== id);
      if (current.length >= 2) {
        setNotice("一次只对比两支。先取消一支。");
        return current;
      }
      return [...current, id];
    });
  }

  function compare() {
    if (picked.length !== 2) return;
    void Taro.navigateTo({ url: `/pages/compare/index?ids=${picked.map(encodeURIComponent).join(",")}` });
  }

  return (
    <View className="page catalog-page">
      <PageHeading kicker="豆单" title="先分清在售和选品。" body="在售才能购买。未开售只展示官方菜单价。选品中不定价。" />
      <View className="search-row">
        <Input
          className="search-input"
          value={draft}
          placeholder="搜索名称、产地或风味"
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
      <View className="catalog-meta">
        <Text className="muted">{loading ? "正在核对店铺目录…" : `${visible.length} 支`}</Text>
        <Text className="muted">已选 {picked.length}/2</Text>
      </View>
      {error ? <Text className="error" onClick={() => load(draft)}>{error}。点击重试。品牌豆单仍可浏览，但不能当成在售。</Text> : null}
      {notice ? <Text className="warning">{notice}</Text> : null}
      {!loading && visible.length === 0 ? <Empty title="没有符合的豆" body="清空筛选后再看。" /> : null}
      {visible.map((row) => (
        <View key={row.id}>
          <ShelfLine row={row} onClick={() => Taro.navigateTo({ url: openShelf(row) })} />
          <Button className={picked.includes(row.id) ? "chip on" : "chip"} onClick={() => toggle(row.id)}>
            {picked.includes(row.id) ? "取消对比" : "加入对比"}
          </Button>
        </View>
      ))}
      <View className="dock">
        <Button className="btn" disabled={picked.length !== 2} onClick={compare}>
          {picked.length === 2 ? "对比这两支" : "请选择两支再对比"}
        </Button>
      </View>
    </View>
  );
}
