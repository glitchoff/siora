import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { ArrowLeft, Calendar, User } from "lucide-react";
import { DocsOutline } from "#/components/docs-outline";
import { Markify } from "#/components/markify/config";
import { Button } from "#/components/ui/button";
import { extractHeadings } from "#/lib/headings";
import { getBlogPostContent, getBlogPostMeta, getBlogPosts } from "#/lib/source";
import { pageHead } from "#/lib/head";
import { site } from "#/lib/seo";

export const Route = createFileRoute("/blog/$slug")({
	loader: ({ params }) => {
		const meta = getBlogPostMeta(params.slug);
		if (!meta) throw notFound();
		const content = getBlogPostContent(params.slug);
		if (!content) throw notFound();

		// Related posts: score every other post by shared tags, then fall back
		// to recency so the section is never empty on a single-tag article.
		const others = getBlogPosts().filter((p) => p.slug !== params.slug);
		const scored = others
			.map((p) => ({
				post: p,
				score: p.tags.filter((t) => meta.tags.includes(t)).length,
			}))
			.sort((a, b) => b.score - a.score);

		const related = scored.slice(0, 3).map(({ post: p }) => ({
			slug: p.slug,
			title: p.title,
			description: p.description,
		}));

		return { ...meta, content, headings: extractHeadings(content), related };
	},
	head: ({ loaderData }) =>
		loaderData
			? pageHead({
					path: `/blog/${loaderData.slug}`,
					title: `${loaderData.title} - ${site.name}`,
					description: loaderData.description,
				})
			: {},
	component: BlogPostPage,
});

function BlogPostPage() {
	const post = Route.useLoaderData();
	const related = post.related;

	return (
		<div className="relative overflow-x-clip">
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
						{post.tags.length > 0 ? (
							<p className="font-mono text-sm text-muted-foreground">
								{post.tags.slice(0, 3).join(' · ')}
							</p>
						) : null}

						<h1 className="text-3xl leading-tight font-medium tracking-tight sm:text-4xl">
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

					{related.length > 0 ? (
						<section className="mt-20 border-t border-[var(--line)] pt-8">
							<h2 className="text-xs font-medium text-muted-foreground">Related</h2>
							<ul className="mt-5 space-y-5">
								{related.map((item) => (
									<li key={item.slug}>
										<Link
											to="/blog/$slug"
											params={{ slug: item.slug }}
											className="group block"
										>
											<h3 className="text-base font-semibold tracking-[-0.01em] text-foreground transition-colors group-hover:text-[var(--lagoon-deep)]">
												{item.title}
											</h3>
											<p className="mt-1 line-clamp-2 text-sm leading-relaxed text-muted-foreground">
												{item.description}
											</p>
										</Link>
									</li>
								))}
							</ul>
						</section>
					) : null}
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
