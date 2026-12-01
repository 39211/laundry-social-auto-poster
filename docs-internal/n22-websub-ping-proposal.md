# N22 提案：guides-feed.xml 的 WebSub ping 要不要自動化（只是提案，尚未實作、尚未送出任何 ping）

日期：2026-12-02　狀態：待 豪鑫 決定

## 現在的狀態

- `seo-overrides/guides-feed.xml` 是 Atom 1.0，列最新 30 篇 guides，由 `npm run build-guides-feed` 產生。
- feed 內只**宣告**了 hub：`<link rel="hub" href="https://pubsubhubbub.appspot.com/"/>`。
- 這個 PR 沒有任何程式會連到 hub。`test/guidesFeedN22.test.ts` 有一條測試擋住 `src/buildGuidesFeed.ts` 出現網路呼叫。

## WebSub ping 是什麼

feed 更新後，向 hub 送一個 POST，hub 才會去重抓 feed 並通知訂閱者：

```
curl -X POST https://pubsubhubbub.appspot.com/ \
  -d hub.mode=publish \
  -d hub.url=https://sixiangjialaundry.com/guides-feed.xml
```

只通知「已訂閱的人」。沒人訂閱時，ping 沒有任何效果，也不會讓 Google 搜尋更快收錄。

## 我不確定的事

- 沒有公開證據顯示 Google 搜尋會因為 WebSub ping 而更快收錄 guides。要靠 Search Console 的 sitemap 提交／抓取紀錄自己驗證，這裡沒有量測。
- 宣告 hub 之後，是否真的有訂閱者，從這個 repo 看不到。

## 選項

| 選項 | 做法 | 風險 |
| --- | --- | --- |
| A. 不自動化（建議先這樣） | 需要時由 豪鑫 同意後手動跑上面的 curl，一次一個動作 | 無 |
| B. deploy 後自動 ping | 在 io repo 的 `pages.yml` 部署成功後加一步：只在 `guides-feed.xml` 內容有變時 POST，`continue-on-error: true`，每日最多一次 | 要改 io 的 workflow（需另開 PR 並經同意）；feed 還沒上線就 ping 會抓到舊檔；失敗要靜默 |
| C. 在 laundry repo 的 CI 裡 ping | 不建議：merge 不等於已上線，會在 feed 還沒部署時就送出 | 會送出無效 ping |

## 若選 B，需要先滿足

1. `guides-feed.xml` 已在 `https://sixiangjialaundry.com/guides-feed.xml` 回 200（先用 curl 驗證，不靠推測）。
2. 只在 feed 的 `<updated>` 或 entry 清單有變時才 ping，避免每天固定噪音。
3. 步驟失敗不得讓部署失敗。
4. 這是對外部服務的請求，等同送出動作，上線前需要 豪鑫 明確同意。

## 這個 PR 沒做的事

- 沒有 ping。
- 沒有改 `robots.txt`：live 的 robots.txt 由 io repo 手動維護，而且比 laundry 的 generator 多了幾個 crawler。若在 `seo-overrides/` 放一份，會在每日 02:10 的 overlay 覆蓋掉 io 那份，之後 io 端的修改會被悄悄蓋掉。若要宣告，建議直接在 io 的 `robots.txt` 加一行 `Sitemap: https://sixiangjialaundry.com/guides-feed.xml`，或在 Search Console 手動提交 feed。
- 沒有把 feed 加進 sitemap.xml（feed 不是 HTML 頁，放進 sitemap 沒有意義）。
