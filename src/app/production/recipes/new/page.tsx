import Link from "next/link";
import { NewRecipeForm } from "@/components/recipe/new-recipe-form";

export default function NewRecipePage() {
  return (
    <div className="flex flex-col gap-6">
      <div className="text-sm">
        <Link
          href="/production/recipes"
          className="text-muted-foreground hover:text-foreground"
        >
          ← 配方列表
        </Link>
      </div>
      <header>
        <h1 className="font-display text-3xl tracking-tight text-brand-ink">
          新建配方
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          先建草稿版本；发布后若已被生产引用则不可改写。
        </p>
      </header>
      <NewRecipeForm />
    </div>
  );
}
