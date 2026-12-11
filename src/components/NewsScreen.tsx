import { useMemo, useState } from 'react';
import { ExternalLink, Newspaper, RefreshCw, Search } from 'lucide-react';
import { CATEGORY_LABELS } from '../data/instruments';
import type { AssetCategory, FeedStatus, NewsArticle } from '../types/market';
import { formatRelativeTime } from '../utils/formatters';
import { FeedStatusLabel } from './FeedStatusLabel';

const NEWS_TABS: Array<{ id: 'all' | AssetCategory; label: string }> = [
  { id: 'all', label: 'All News' },
  { id: 'metals', label: 'Precious Metals' },
  { id: 'forex', label: 'Forex' },
  { id: 'crypto', label: 'Crypto' },
  { id: 'indices', label: 'Indices' },
  { id: 'commodities', label: 'Commodities' },
];

interface NewsScreenProps {
  articles: NewsArticle[];
  feedStatus: FeedStatus;
  provider: string;
  isLoading: boolean;
  onRefresh: () => void;
  onOpenChart: (symbol: string) => void;
}

export function NewsScreen({
  articles,
  feedStatus,
  provider,
  isLoading,
  onRefresh,
  onOpenChart,
}: NewsScreenProps) {
  const [category, setCategory] = useState<'all' | AssetCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return articles.filter((a) => {
      if (category !== 'all' && a.category !== category) return false;
      if (!q) return true;
      return (
        a.title.toLowerCase().includes(q) ||
        a.summary.toLowerCase().includes(q) ||
        a.source.toLowerCase().includes(q) ||
        a.relatedSymbols.some((s) => s.toLowerCase().includes(q))
      );
    });
  }, [articles, category, searchQuery]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-semibold text-[#F1F2F6]">Financial News</h1>
            <FeedStatusLabel status={feedStatus} provider={provider} />
          </div>
          <p className="text-sm text-[#8E96A8] mt-0.5">
            Real-time market headlines covering Gold, Forex, Crypto, Indices, and Commodities.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <div className="relative flex-1 sm:w-64">
            <Search
              className="w-4 h-4 text-[#7E8699] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search headlines, Fed, Gold..."
              aria-label="Search financial news"
              className="w-full bg-[#111318] border border-[#232733] rounded-lg pl-9 pr-3 py-2 text-sm text-[#F1F2F6] placeholder:text-[#6E7689] focus:outline-none focus:border-[#D4AF37]/60"
            />
          </div>
          <button
            type="button"
            onClick={onRefresh}
            aria-label="Refresh news feed"
            className="p-2.5 rounded-lg bg-[#111318] border border-[#232733] text-[#C8CEDB] hover:border-[#D4AF37]/50 hover:text-[#E6C55A]"
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin text-[#D4AF37]' : ''}`} aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Category Filter Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1" role="tablist" aria-label="News categories">
        {NEWS_TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={category === tab.id}
            onClick={() => setCategory(tab.id)}
            className={`px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
              category === tab.id
                ? 'bg-[#D4AF37] text-[#0A0B0E]'
                : 'bg-[#111318] border border-[#232733] text-[#A1A8B8] hover:text-[#F1F2F6]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* News Feed List */}
      <div className="bg-[#111318] border border-[#232733] rounded-xl overflow-hidden">
        {isLoading && articles.length === 0 ? (
          <div className="p-6 space-y-4">
            {[1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="space-y-2">
                <div className="h-4 w-3/4 rounded bg-[#161921] animate-pulse" />
                <div className="h-3 w-1/2 rounded bg-[#161921] animate-pulse" />
              </div>
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <Newspaper className="w-8 h-8 text-[#D4AF37]/50 mx-auto" aria-hidden="true" />
            <h2 className="text-base font-semibold text-[#F1F2F6]">
              {articles.length === 0 ? 'News Feed Unavailable' : 'No Matching Headlines'}
            </h2>
            <p className="text-sm text-[#8E96A8] max-w-md mx-auto">
              {articles.length === 0
                ? 'Could not connect to the live news wire. Please retry shortly.'
                : 'Try broadening your search query or switching to All News.'}
            </p>
            <button
              type="button"
              onClick={
                articles.length === 0
                  ? onRefresh
                  : () => {
                      setCategory('all');
                      setSearchQuery('');
                    }
              }
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#D4AF37] text-[#0A0B0E]"
            >
              {articles.length === 0 ? 'Retry News Feed' : 'Show All News'}
            </button>
          </div>
        ) : (
          <div className="divide-y divide-[#1D212B]">
            {filtered.map((article) => (
              <article
                key={article.id}
                className="p-5 hover:bg-[#161921]/75 transition-colors flex flex-col gap-2"
              >
                <div className="flex flex-wrap items-center gap-2 text-xs text-[#8E96A8]">
                  <span className="font-medium text-[#D4AF37]">
                    {article.category === 'macro'
                      ? 'Macro'
                      : CATEGORY_LABELS[article.category]}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{article.source}</span>
                  <span aria-hidden="true">·</span>
                  <time dateTime={article.publishedAt} className="font-mono tabular-nums">
                    {formatRelativeTime(article.publishedAt)}
                  </time>
                </div>

                <a
                  href={article.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group inline-flex items-start justify-between gap-3 text-base font-semibold text-[#F1F2F6] hover:text-[#E6C55A] transition-colors leading-snug"
                >
                  <span>{article.title}</span>
                  <ExternalLink
                    className="w-4 h-4 text-[#7E8699] group-hover:text-[#D4AF37] shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                </a>

                {article.summary && article.summary !== article.title && (
                  <p className="text-sm text-[#A1A8B8] leading-relaxed max-w-3xl">
                    {article.summary}
                  </p>
                )}

                {article.relatedSymbols.length > 0 && (
                  <div className="pt-1 flex flex-wrap items-center gap-2 text-xs">
                    <span className="text-[#7E8699]">Related charts:</span>
                    {article.relatedSymbols.map((sym) => (
                      <button
                        key={sym}
                        type="button"
                        onClick={() => onOpenChart(sym)}
                        className="font-mono font-medium text-[#E6C55A] hover:underline"
                      >
                        {sym}
                      </button>
                    ))}
                  </div>
                )}
              </article>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
