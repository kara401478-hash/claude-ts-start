/**
 * hatena_blog.ts — AI記事生成 → はてなブログ自動投稿
 *
 * 使い方:
 *   1. .envに必要な情報を追加
 *   2. npx tsx src/hatena_blog.ts
 */

import Groq from "groq-sdk";
import * as dotenv from "dotenv";

dotenv.config();

// ---- 設定 (.envに書いてもOK) ----
const HATENA_ID = process.env.HATENA_ID ?? "あなたのはてなID";
const BLOG_DOMAIN = process.env.BLOG_DOMAIN ?? "あなたのブログ.hatenablog.com";
const API_KEY = process.env.HATENA_API_KEY ?? "あなたのAPIキー";

// ---- 型定義 ----

interface BlogPost {
  title: string;
  content: string;
  categories: string[];
  isDraft: boolean; // trueだと下書き保存、falseだと即公開
}

interface GenerateRequest {
  theme: string;       // 記事のテーマ
  targetLength: number; // 文字数の目安
}

// ---- AI記事生成 ----

const groq = new Groq();

async function generateArticle(req: GenerateRequest): Promise<BlogPost> {
  console.log(`\n記事を生成中: "${req.theme}"...\n`);

  const response = await groq.chat.completions.create({
    model: "llama-3.3-70b-versatile",
    max_tokens: 2048,
    messages: [
      {
        role: "system",
        content: `あなたはブログライターです。
読みやすく、SEOに強いブログ記事を日本語で書いてください。
以下のJSON形式のみで返してください（他の文章は不要）:
{
  "title": "記事タイトル",
  "content": "記事本文（HTML形式）",
  "categories": ["カテゴリ1", "カテゴリ2"]
}`,
      },
      {
        role: "user",
        content: `テーマ: ${req.theme}\n目安文字数: ${req.targetLength}文字`,
      },
    ],
  });

  const raw = response.choices[0].message.content ?? "{}";

  // JSONを取り出してパース
  const jsonMatch = raw.match(/\{[\s\S]*\}/);
  if (!jsonMatch) throw new Error("AIのレスポンスからJSONを取得できませんでした");

  const parsed = JSON.parse(jsonMatch[0]);

  return {
    title: parsed.title,
    content: parsed.content,
    categories: parsed.categories ?? [],
    isDraft: true, // まず下書きで投稿（安全のため）
  };
}

// ---- はてなブログに投稿 ----

async function postToHatena(post: BlogPost): Promise<string> {
  console.log(`投稿中: "${post.title}"...`);

  const url = `https://blog.hatena.ne.jp/${HATENA_ID}/${BLOG_DOMAIN}/atom/entry`;

  // はてなブログはAtomPub形式でXMLを送る
  const xml = `<?xml version="1.0" encoding="utf-8"?>
<entry xmlns="http://www.w3.org/2005/Atom"
       xmlns:app="http://www.w3.org/2007/app">
  <title>${post.title}</title>
  <content type="text/html">${post.content}</content>
  ${post.categories.map((c) => `<category term="${c}" />`).join("\n  ")}
  <app:control>
    <app:draft>${post.isDraft ? "yes" : "no"}</app:draft>
  </app:control>
</entry>`;

  // Basic認証（はてなID:APIキー）
  const credentials = Buffer.from(`${HATENA_ID}:${API_KEY}`).toString("base64");

  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/atom+xml",
      Authorization: `Basic ${credentials}`,
    },
    body: xml,
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`投稿失敗: ${res.status} ${text}`);
  }

  const resultText = await res.text();

  // レスポンスから記事URLを取得
  const urlMatch = resultText.match(/<link[^>]*rel="alternate"[^>]*href="([^"]+)"/);
  return urlMatch ? urlMatch[1] : "URL取得できませんでした";
}

// ---- メイン ----

async function main(): Promise<void> {
  // ここのテーマを変えるだけで色んな記事が作れる！
  const theme = "TypeScriptを学び始めた初心者が最初にやるべき3つのこと";

  try {
    // 1. AI記事生成
    const post = await generateArticle({
      theme,
      targetLength: 1000,
    });

    console.log("--- 生成された記事 ---");
    console.log("タイトル:", post.title);
    console.log("カテゴリ:", post.categories.join(", "));
    console.log("文字数:", post.content.length, "文字");
    console.log("状態: 下書き");

    // 2. はてなブログに投稿
    const postUrl = await postToHatena(post);
    console.log("\n投稿成功！");
    console.log("URL:", postUrl);

  } catch (error) {
    console.error("エラー:", error);
  }
}

main();
