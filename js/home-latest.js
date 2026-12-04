/**
 * ホームページ案内向け：ギャラリー / ブログ / 制作紹介の最新3件
 */
(function () {
  const HOME_LIMIT = 3;
  const DEFAULT_BLOG_THUMB = "images/guide/blog.png";
  const DEFAULT_WORK_THUMB = "images/guide/works.jpg";

  /**
   * @param {string} relativePath
   * @returns {string}
   */
  function toUrl(relativePath) {
    return new URL(relativePath, window.location.href).href;
  }

  /**
   * @param {{ media_type?: string, media_url?: string, thumbnail_url?: string | null, local_media_path?: string | null } | null | undefined} item
   * @returns {string}
   */
  function resolveMediaUrl(item) {
    if (!item) {
      return "";
    }
    if (typeof item.local_media_path === "string" && item.local_media_path) {
      return item.local_media_path;
    }
    if (item.media_type === "VIDEO") {
      return item.thumbnail_url || item.media_url || "";
    }
    return item.media_url || item.thumbnail_url || "";
  }

  /**
   * @param {HTMLElement} root
   * @param {Array<{ href: string, imageSrc: string, title: string, imageOnly?: boolean }>} items
   */
  function renderThumbRow(root, items) {
    root.innerHTML = "";

    if (!items.length) {
      root.hidden = true;
      return;
    }

    const row = document.createElement("div");
    row.className = "home-latest-row";

    items.forEach((item) => {
      const link = document.createElement("a");
      link.className = "home-latest-item";
      link.href = item.href;
      link.title = item.title;

      const media = document.createElement("span");
      media.className = "home-latest-thumb";

      const img = document.createElement("img");
      img.src = item.imageSrc;
      img.alt = item.imageOnly ? item.title : "";
      img.loading = "lazy";
      img.decoding = "async";
      media.appendChild(img);
      link.appendChild(media);

      if (!item.imageOnly) {
        const label = document.createElement("span");
        label.className = "home-latest-label";
        label.textContent = item.title;
        link.appendChild(label);
      }

      row.appendChild(link);
    });

    root.appendChild(row);
    root.hidden = false;
  }

  async function loadGallery() {
    const root = document.querySelector('[data-home-latest="gallery"]');
    if (!(root instanceof HTMLElement)) {
      return;
    }

    try {
      const [archiveRes, classRes] = await Promise.all([
        fetch(toUrl("data/instagram.json"), { cache: "no-cache" }),
        fetch(toUrl("data/instagram-classifications.json"), { cache: "no-cache" }),
      ]);

      if (!archiveRes.ok) {
        root.hidden = true;
        return;
      }

      const archive = await archiveRes.json();
      const posts = Array.isArray(archive && archive.posts) ? archive.posts : [];
      const classifications = classRes.ok && window.InstagramClassifications
        ? window.InstagramClassifications.parseClassifications(await classRes.json())
        : null;

      const listed = window.InstagramClassifications
        ? window.InstagramClassifications.selectClassifiedPosts(posts, classifications)
        : posts.filter((post) => post && post.permalink && resolveMediaUrl(post));

      const items = listed
        .filter((post) => post && post.id != null && resolveMediaUrl(post))
        .slice(0, HOME_LIMIT)
        .map((post) => ({
          href: `instagram.html?post=${encodeURIComponent(String(post.id))}`,
          imageSrc: resolveMediaUrl(post),
          title: "ギャラリーの投稿",
          imageOnly: true,
        }));

      renderThumbRow(root, items);
    } catch (error) {
      console.error("[home-latest] gallery failed", error);
      root.hidden = true;
    }
  }

  async function loadBlog() {
    const root = document.querySelector('[data-home-latest="blog"]');
    if (!(root instanceof HTMLElement)) {
      return;
    }

    const Blog = window.BlogCommon;
    if (!Blog) {
      root.hidden = true;
      return;
    }

    try {
      const response = await fetch(toUrl("data/posts/posts-index.json"), { cache: "no-cache" });
      if (!response.ok) {
        root.hidden = true;
        return;
      }

      const parsed = Blog.parsePostsIndex(await response.json());
      if (!parsed || !parsed.length) {
        root.hidden = true;
        return;
      }

      const posts = Blog.sortPostsByNewest(parsed).slice(0, HOME_LIMIT);
      const items = posts.map((post) => {
        const thumb = typeof post.thumbnail === "string" ? post.thumbnail.trim() : "";
        const imageSrc = Blog.resolveThumbnailUrl(thumb) || DEFAULT_BLOG_THUMB;
        return {
          href: Blog.resolvePostHref(post),
          imageSrc,
          title: post.title,
          imageOnly: false,
        };
      });

      renderThumbRow(root, items);
    } catch (error) {
      console.error("[home-latest] blog failed", error);
      root.hidden = true;
    }
  }

  /**
   * @param {unknown} imageValue
   * @returns {string | null}
   */
  function resolveWorkImage(imageValue) {
    if (typeof imageValue !== "string") {
      return null;
    }
    const trimmed = imageValue.trim();
    if (!trimmed) {
      return null;
    }
    const lower = trimmed.toLowerCase();
    if (
      lower.startsWith("javascript:") ||
      lower.startsWith("data:") ||
      lower.startsWith("blob:")
    ) {
      return null;
    }
    if (trimmed.startsWith("/") || trimmed.startsWith("images/")) {
      return trimmed;
    }
    return null;
  }

  /**
   * @param {{ path?: unknown, slug?: unknown }} entry
   * @returns {string | null}
   */
  function resolveWorkHref(entry) {
    if (typeof entry.path === "string") {
      const trimmed = entry.path.trim();
      if (
        trimmed &&
        !trimmed.includes("..") &&
        !trimmed.toLowerCase().startsWith("javascript:") &&
        /^\/works\/[^/]+\.html$/.test(trimmed.startsWith("/") ? trimmed : `/${trimmed}`)
      ) {
        return trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
      }
    }
    if (typeof entry.slug === "string" && entry.slug.trim()) {
      return `/works/${encodeURIComponent(entry.slug.trim())}.html`;
    }
    return null;
  }

  async function loadWorks() {
    const root = document.querySelector('[data-home-latest="works"]');
    if (!(root instanceof HTMLElement)) {
      return;
    }

    try {
      const response = await fetch(toUrl("data/works/works-index.json"), { cache: "no-cache" });
      if (!response.ok) {
        root.hidden = true;
        return;
      }

      const data = await response.json();
      if (!Array.isArray(data) || !data.length) {
        root.hidden = true;
        return;
      }

      /** @type {Array<{ href: string, imageSrc: string, title: string, publishedAt: string }>} */
      const normalized = [];

      data.forEach((entry) => {
        if (!entry || typeof entry !== "object") {
          return;
        }
        const title = typeof entry.title === "string" ? entry.title.trim() : "";
        const href = resolveWorkHref(entry);
        if (!title || !href) {
          return;
        }
        const publishedAt = typeof entry.publishedAt === "string" ? entry.publishedAt.trim() : "";
        normalized.push({
          title,
          href,
          imageSrc: resolveWorkImage(entry.featuredImage) || DEFAULT_WORK_THUMB,
          publishedAt,
        });
      });

      normalized.sort((left, right) => right.publishedAt.localeCompare(left.publishedAt));

      renderThumbRow(
        root,
        normalized.slice(0, HOME_LIMIT).map((work) => ({
          href: work.href,
          imageSrc: work.imageSrc,
          title: work.title,
          imageOnly: false,
        })),
      );
    } catch (error) {
      console.error("[home-latest] works failed", error);
      root.hidden = true;
    }
  }

  loadGallery();
  loadBlog();
  loadWorks();
})();
