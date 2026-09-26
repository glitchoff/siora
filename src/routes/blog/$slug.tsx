import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { ArrowLeft, Calendar, User } from "lucide-react";
import { DocsOutline } from "#/components/docs-outline";
import { Markify } from "#/components/markify/config";
import { Badge } from "#/components/ui/badge";
import { Button } from "#/components/ui/button";
import { extractHeadings } from "#/lib/headings";
import { getBlogPostContent, getBlogPostMeta } from "#/lib/source";

export const Route = createFileRoute("/blog/$slug")({
	loader: ({ params }) => {
		const meta = getBlogPostMeta(params.slug);
		if (!meta) throw notFound();
		const content = getBlogPostContent(params.slug);
		if (!content) throw notFound();
		return { ...meta, content, headings: extractHeadings(content) };
	},
	component: BlogPostPage,
});

function BlogPostPage() {
	const post = Route.useLoaderData();

	return (
		<div className="relative overflow-x-clip">
			<div className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[360px] bg-[radial-gradient(ellipse_at_top,_var(--hero-a),transparent_70%)]" />

			{/* `overflow-x-clip` above, not `overflow-hidden` — a real overflow
			    value would make this a scroll container and break `sticky`. */}
			{/* Symmetric side columns keep the article centred in the viewport
			    while the outline occupies the right gutter. */}
			<div className="mx-auto grid max-w-7xl gap-x-10 px-4 pt-12 pb-24 sm:px-6 xl:grid-cols-[1fr_minmax(0,46rem)_1fr]">
				<div className="min-w-0 xl:col-start-2">
					<Button variant="ghost" size="sm" className="-ml-2 mb-8">
						<Link to="/blog" className="inline-flex items-center gap-2">
							<ArrowLeft className="size-4" />
							All posts
						</Link>
					</Button>

					<header className="space-y-5">
						<div className="flex flex-wrap items-center gap-2">
							{post.tags.slice(0, 3).map((tag) => (
								<Badge
									key={tag}
									variant="outline"
									className="rounded-full border-[var(--chip-line)] text-[var(--kicker)]"
								>
									{tag}
								</Badge>
							))}
						</div>

						<h1 className="text-3xl leading-tight font-extrabold tracking-tight sm:text-4xl">
							{post.title}
						</h1>

						{post.description ? (
							<p className="text-lg leading-relaxed text-muted-foreground">
								{post.description}
							</p>
						) : null}

						<div className="flex flex-wrap items-center gap-4 text-sm text-muted-foreground">
							<span className="flex items-center gap-1.5">
								<Calendar className="size-4 opacity-70" />
								<time dateTime={post.date}>{formatDate(post.date)}</time>
							</span>
							{post.author ? (
								<span className="flex items-center gap-1.5">
									<User className="size-4 opacity-70" />
									{post.author}
								</span>
							) : null}
						</div>
					</header>

					<div className="mt-12">
						<Markify>{post.content}</Markify>
					</div>
				</div>

				<aside className="hidden xl:col-start-3 xl:block">
					{/* `overflow-y-auto` clips its inline axis too, and the outline's
					    rail sits at x=0 with the active dot straddling it — hence
					    the left padding, so neither gets sliced. */}
					<div className="sticky top-24 max-h-[calc(100vh-8rem)] overflow-y-auto pt-1 pr-2 pb-8 pl-3">
						<DocsOutline headings={post.headings} />
					</div>
				</aside>
			</div>
		</div>
	);
}

function formatDate(date: string) {
	if (!date) return "";
	return new Date(date).toLocaleDateString("en-US", {
		month: "long",
		day: "numeric",
		year: "numeric",
	});
}
