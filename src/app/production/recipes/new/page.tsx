import Link from "next/link";
import { NewRecipeForm } from "@/components/recipe/new-recipe-form";
import { buttonVariants } from "@/components/ui/button";
import { Toolbar } from "@/components/ui/toolbar";
import { cn } from "@/lib/utils";

export default function NewRecipePage() {
  return (
    <div className="mx-auto flex w-full max-w-[1240px] flex-col gap-5">
      <Toolbar
        title="新建配方"
        description="先建草稿版本；发布后若已被生产引用则不可改写。"
      >
        <Link
          href="/production/recipes"
          className={cn(
            buttonVariants({ variant: "outline", size: "lg" }),
            "min-h-11",
          )}
        >
          配方列表
        </Link>
      </Toolbar>
      <NewRecipeForm />
    </div>
  );
}
