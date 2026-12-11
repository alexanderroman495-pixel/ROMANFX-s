import { useEffect, useMemo, useState } from 'react';
import { Calculator, Layers, Scale, ShieldAlert } from 'lucide-react';
import { INSTRUMENT_MAP, INSTRUMENTS } from '../data/instruments';
import type { MarketQuote } from '../types/market';
import {
  calculateLotSize,
  calculatePipValue,
  calculatePositionSize,
  calculateRiskReward,
} from '../utils/calculators';
import { formatPrice } from '../utils/formatters';

type ToolTab = 'pip' | 'lot' | 'position' | 'rr';

interface ToolsScreenProps {
  markets: MarketQuote[];
  defaultRiskPercent: number;
  accountCurrency: 'USD' | 'EUR' | 'GBP';
}

export function ToolsScreen({
  markets,
  defaultRiskPercent,
  accountCurrency,
}: ToolsScreenProps) {
  const [activeTab, setActiveTab] = useState<ToolTab>('pip');
  const [symbol, setSymbol] = useState('XAUUSD');

  const inst = INSTRUMENT_MAP.get(symbol) ?? INSTRUMENTS[0];
  const quote = useMemo(() => markets.find((m) => m.symbol === symbol), [markets, symbol]);
  const liveOrInputPrice = quote?.price ?? 0;

  // Shared editable price field (prefilled when real market quote is available)
  const [manualPrice, setManualPrice] = useState('');
  useEffect(() => {
    if (quote?.price !== null && quote?.price !== undefined) {
      setManualPrice(String(quote.price));
    }
  }, [symbol, quote?.price]);

  const effectivePrice = Number(manualPrice) > 0 ? Number(manualPrice) : liveOrInputPrice;

  // Pip calculator inputs
  const [pipLots, setPipLots] = useState('1.0');
  const [pipCount, setPipCount] = useState('25');

  // Lot Size calculator inputs
  const [accountBalance, setAccountBalance] = useState('10000');
  const [riskPercent, setRiskPercent] = useState(String(defaultRiskPercent));
  const [stopLossPips, setStopLossPips] = useState('30');

  // Position Size inputs
  const [entryPrice, setEntryPrice] = useState('');
  const [stopPrice, setStopPrice] = useState('');

  // Risk/Reward inputs
  const [rrDirection, setRrDirection] = useState<'long' | 'short'>('long');
  const [rrTakeProfit, setRrTakeProfit] = useState('');
  const [rrUnits, setRrUnits] = useState('10');

  // Sync realistic entry/SL/TP defaults whenever instrument live price updates
  useEffect(() => {
    if (effectivePrice > 0) {
      setEntryPrice(effectivePrice.toFixed(inst.decimals));
      setStopPrice((effectivePrice * 0.992).toFixed(inst.decimals));
      setRrTakeProfit((effectivePrice * 1.024).toFixed(inst.decimals));
    }
  }, [symbol, inst.decimals, quote?.price]);

  const pipResult = useMemo(
    () =>
      calculatePipValue({
        instrument: inst,
        lots: Number(pipLots),
        pips: Number(pipCount),
        currentPrice: effectivePrice,
      }),
    [inst, pipLots, pipCount, effectivePrice],
  );

  const lotResult = useMemo(
    () =>
      calculateLotSize({
        instrument: inst,
        accountBalance: Number(accountBalance),
        riskPercent: Number(riskPercent),
        stopLossPips: Number(stopLossPips),
        currentPrice: effectivePrice,
      }),
    [inst, accountBalance, riskPercent, stopLossPips, effectivePrice],
  );

  const positionResult = useMemo(
    () =>
      calculatePositionSize({
        accountBalance: Number(accountBalance),
        riskPercent: Number(riskPercent),
        entryPrice: Number(entryPrice),
        stopLossPrice: Number(stopPrice),
      }),
    [accountBalance, riskPercent, entryPrice, stopPrice],
  );

  const rrResult = useMemo(
    () =>
      calculateRiskReward({
        direction: rrDirection,
        entryPrice: Number(entryPrice),
        stopLossPrice: Number(stopPrice),
        takeProfitPrice: Number(rrTakeProfit),
        units: Number(rrUnits),
      }),
    [rrDirection, entryPrice, stopPrice, rrTakeProfit, rrUnits],
  );

  const currencySymbol =
    accountCurrency === 'EUR' ? '€' : accountCurrency === 'GBP' ? '£' : '$';

  const toolsMeta: Array<{ id: ToolTab; title: string; subtitle: string; icon: typeof Calculator }> = [
    { id: 'pip', title: 'Pip Calculator', subtitle: 'Calculate pip value', icon: Calculator },
    { id: 'lot', title: 'Lot Size Calculator', subtitle: 'Model contract sizing', icon: Layers },
    { id: 'position', title: 'Unit Sizing', subtitle: 'Estimate risk exposure', icon: ShieldAlert },
    { id: 'rr', title: 'Risk / Reward', subtitle: 'Model analytical ratio', icon: Scale },
  ];

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold text-[#F1F2F6]">Market Risk & Sizing Calculators</h1>
        <p className="text-sm text-[#8E96A8] mt-0.5">
          Educational analytical sizing and risk modeling calculators. ANALYSIS ONLY — NO TRADING.
        </p>
      </div>

      {/* 4 Tool Cards Selector */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3" role="tablist" aria-label="Calculator tools">
        {toolsMeta.map((tool) => {
          const Icon = tool.icon;
          const active = activeTab === tool.id;
          return (
            <button
              key={tool.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(tool.id)}
              className={`text-left p-4 rounded-xl border transition-colors flex items-center gap-3.5 ${
                active
                  ? 'bg-[#D4AF37]/12 border-[#D4AF37] text-[#F1F2F6]'
                  : 'bg-[#111318] border-[#232733] text-[#C8CEDB] hover:border-[#D4AF37]/40'
              }`}
            >
              <div
                className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${
                  active ? 'bg-[#D4AF37] text-[#0A0B0E]' : 'bg-[#161921] text-[#D4AF37]'
                }`}
              >
                <Icon className="w-5 h-5" aria-hidden="true" />
              </div>
              <div>
                <div className="text-sm font-semibold">{tool.title}</div>
                <div className="text-xs text-[#8E96A8]">{tool.subtitle}</div>
              </div>
            </button>
          );
        })}
      </div>

      {/* Calculator Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Inputs Panel */}
        <div className="lg:col-span-7 bg-[#111318] border border-[#232733] rounded-xl p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="tool-symbol" className="block text-xs font-medium text-[#A1A8B8] mb-1.5">
                Instrument
              </label>
              <select
                id="tool-symbol"
                value={symbol}
                onChange={(e) => setSymbol(e.target.value)}
                className="w-full bg-[#0A0B0E] border border-[#232733] rounded-lg px-3 py-2.5 text-sm text-[#F1F2F6] focus:outline-none focus:border-[#D4AF37]"
              >
                {INSTRUMENTS.map((item) => (
                  <option key={item.symbol} value={item.symbol} className="bg-[#111318]">
                    {item.symbol} — {item.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="tool-ref-price" className="block text-xs font-medium text-[#A1A8B8] mb-1.5">
                Reference Price ({quote?.price !== null && quote?.price !== undefined ? 'Live Feed' : 'Manual Input'})
              </label>
              <input
                id="tool-ref-price"
                type="number"
                step="any"
                value={manualPrice}
                onChange={(e) => setManualPrice(e.target.value)}
                placeholder="Enter price"
                className="w-full bg-[#0A0B0E] border border-[#232733] rounded-lg px-3 py-2.5 font-mono tabular-nums text-sm text-[#F1F2F6] focus:outline-none focus:border-[#D4AF37]"
              />
            </div>
          </div>

          {activeTab === 'pip' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="pip-lots" className="block text-xs font-medium text-[#A1A8B8] mb-1.5">
                  Contract Size (Standard Lots)
                </label>
                <input
                  id="pip-lots"
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={pipLots}
                  onChange={(e) => setPipLots(e.target.value)}
                  className="w-full bg-[#0A0A0A] border border-[#232733] rounded-lg px-3 py-2.5 font-mono tabular-nums text-sm text-[#F1F2F6] focus:outline-none focus:border-[#D4AF37]"
                />
              </div>
              <div>
                <label htmlFor="pip-count" className="block text-xs font-medium text-[#A1A8B8] mb-1.5">
                  Price Movement (Pips)
                </label>
                <input
                  id="pip-count"
                  type="number"
                  step="1"
                  min="0"
                  value={pipCount}
                  onChange={(e) => setPipCount(e.target.value)}
                  className="w-full bg-[#0A0A0A] border border-[#232733] rounded-lg px-3 py-2.5 font-mono tabular-nums text-sm text-[#F1F2F6] focus:outline-none focus:border-[#D4AF37]"
                />
              </div>
            </div>
          )}

          {activeTab === 'lot' && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label htmlFor="lot-balance" className="block text-xs font-medium text-[#A1A8B8] mb-1.5">
                  Reference Capital ({accountCurrency})
                </label>
                <input
                  id="lot-balance"
                  type="number"
                  min="1"
                  value={accountBalance}
                  onChange={(e) => setAccountBalance(e.target.value)}
                  className="w-full bg-[#0A0A0A] border border-[#232733] rounded-lg px-3 py-2.5 font-mono tabular-nums text-sm text-[#F1F2F6] focus:outline-none focus:border-[#D4AF37]"
                />
              </div>
              <div>
                <label htmlFor="lot-risk" className="block text-xs font-medium text-[#A1A8B8] mb-1.5">
                  Risk Percentage (%)
                </label>
                <input
                  id="lot-risk"
                  type="number"
                  step="0.1"
                  min="0.1"
                  max="100"
                  value={riskPercent}
                  onChange={(e) => setRiskPercent(e.target.value)}
                  className="w-full bg-[#0A0A0A] border border-[#232733] rounded-lg px-3 py-2.5 font-mono tabular-nums text-sm text-[#F1F2F6] focus:outline-none focus:border-[#D4AF37]"
                />
              </div>
              <div>
                <label htmlFor="lot-sl" className="block text-xs font-medium text-[#A1A8B8] mb-1.5">
                  Invalidation Distance (Pips)
                </label>
                <input
                  id="lot-sl"
                  type="number"
                  step="1"
                  min="1"
                  value={stopLossPips}
                  onChange={(e) => setStopLossPips(e.target.value)}
                  className="w-full bg-[#0A0A0A] border border-[#232733] rounded-lg px-3 py-2.5 font-mono tabular-nums text-sm text-[#F1F2F6] focus:outline-none focus:border-[#D4AF37]"
                />
              </div>
            </div>
          )}

          {activeTab === 'position' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="pos-balance" className="block text-xs font-medium text-[#A1A8B8] mb-1.5">
                  Reference Capital ({accountCurrency})
                </label>
                <input
                  id="pos-balance"
                  type="number"
                  value={accountBalance}
                  onChange={(e) => setAccountBalance(e.target.value)}
                  className="w-full bg-[#0A0A0A] border border-[#232733] rounded-lg px-3 py-2.5 font-mono tabular-nums text-sm text-[#F1F2F6] focus:outline-none focus:border-[#D4AF37]"
                />
              </div>
              <div>
                <label htmlFor="pos-risk" className="block text-xs font-medium text-[#A1A8B8] mb-1.5">
                  Risk Allocation (%)
                </label>
                <input
                  id="pos-risk"
                  type="number"
                  step="0.1"
                  value={riskPercent}
                  onChange={(e) => setRiskPercent(e.target.value)}
                  className="w-full bg-[#0A0A0A] border border-[#232733] rounded-lg px-3 py-2.5 font-mono tabular-nums text-sm text-[#F1F2F6] focus:outline-none focus:border-[#D4AF37]"
                />
              </div>
              <div>
                <label htmlFor="pos-entry" className="block text-xs font-medium text-[#A1A8B8] mb-1.5">
                  Entry Price
                </label>
                <input
                  id="pos-entry"
                  type="number"
                  step="any"
                  value={entryPrice}
                  onChange={(e) => setEntryPrice(e.target.value)}
                  className="w-full bg-[#0A0B0E] border border-[#232733] rounded-lg px-3 py-2.5 font-mono tabular-nums text-sm text-[#F1F2F6] focus:outline-none focus:border-[#D4AF37]"
                />
              </div>
              <div>
                <label htmlFor="pos-stop" className="block text-xs font-medium text-[#A1A8B8] mb-1.5">
                  Stop-Loss Price
                </label>
                <input
                  id="pos-stop"
                  type="number"
                  step="any"
                  value={stopPrice}
                  onChange={(e) => setStopPrice(e.target.value)}
                  className="w-full bg-[#0A0B0E] border border-[#232733] rounded-lg px-3 py-2.5 font-mono tabular-nums text-sm text-[#F1F2F6] focus:outline-none focus:border-[#D4AF37]"
                />
              </div>
            </div>
          )}

          {activeTab === 'rr' && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setRrDirection('long')}
                  className={`py-2 text-xs font-semibold rounded-lg border ${
                    rrDirection === 'long'
                      ? 'bg-[#10B981]/15 border-[#10B981] text-[#10B981]'
                      : 'bg-[#0A0B0E] border-[#232733] text-[#8E96A8]'
                  }`}
                >
                  Long Scenario
                </button>
                <button
                  type="button"
                  onClick={() => setRrDirection('short')}
                  className={`py-2 text-xs font-semibold rounded-lg border ${
                    rrDirection === 'short'
                      ? 'bg-[#EF4444]/15 border-[#EF4444] text-[#EF4444]'
                      : 'bg-[#0A0B0E] border-[#232733] text-[#8E96A8]'
                  }`}
                >
                  Short Scenario
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="rr-entry" className="block text-xs font-medium text-[#A1A8B8] mb-1.5">
                    Entry Price
                  </label>
                  <input
                    id="rr-entry"
                    type="number"
                    step="any"
                    value={entryPrice}
                    onChange={(e) => setEntryPrice(e.target.value)}
                    className="w-full bg-[#0A0B0E] border border-[#232733] rounded-lg px-3 py-2.5 font-mono tabular-nums text-sm text-[#F1F2F6] focus:outline-none focus:border-[#D4AF37]"
                  />
                </div>
                <div>
                  <label htmlFor="rr-sl" className="block text-xs font-medium text-[#A1A8B8] mb-1.5">
                    Stop-Loss Price
                  </label>
                  <input
                    id="rr-sl"
                    type="number"
                    step="any"
                    value={stopPrice}
                    onChange={(e) => setStopPrice(e.target.value)}
                    className="w-full bg-[#0A0B0E] border border-[#232733] rounded-lg px-3 py-2.5 font-mono tabular-nums text-sm text-[#F1F2F6] focus:outline-none focus:border-[#D4AF37]"
                  />
                </div>
                <div>
                  <label htmlFor="rr-tp" className="block text-xs font-medium text-[#A1A8B8] mb-1.5">
                    Take-Profit Target
                  </label>
                  <input
                    id="rr-tp"
                    type="number"
                    step="any"
                    value={rrTakeProfit}
                    onChange={(e) => setRrTakeProfit(e.target.value)}
                    className="w-full bg-[#0A0B0E] border border-[#232733] rounded-lg px-3 py-2.5 font-mono tabular-nums text-sm text-[#F1F2F6] focus:outline-none focus:border-[#D4AF37]"
                  />
                </div>
                <div>
                  <label htmlFor="rr-units" className="block text-xs font-medium text-[#A1A8B8] mb-1.5">
                    Reference Size (Units)
                  </label>
                  <input
                    id="rr-units"
                    type="number"
                    step="any"
                    value={rrUnits}
                    onChange={(e) => setRrUnits(e.target.value)}
                    className="w-full bg-[#0A0A0A] border border-[#232733] rounded-lg px-3 py-2.5 font-mono tabular-nums text-sm text-[#F1F2F6] focus:outline-none focus:border-[#D4AF37]"
                  />
                </div>
              </div>
            </div>
          )}

          <div className="pt-3 border-t border-[#232733] flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-[#8E96A8]">
            <span>
              Pip Size: <strong className="font-mono text-[#D4D8E2]">{inst.pipSize}</strong>
            </span>
            <span>
              Contract Size:{' '}
              <strong className="font-mono text-[#D4D8E2]">
                {inst.contractSize.toLocaleString('en-US')}
              </strong>
            </span>
            <span>
              Quote Currency: <strong className="font-mono text-[#D4D8E2]">{inst.quoteCurrency}</strong>
            </span>
          </div>
        </div>

        {/* Results Panel */}
        <div className="lg:col-span-5 bg-[#111318] border border-[#D4AF37]/30 rounded-xl p-5 flex flex-col justify-between">
          <div>
            <h2 className="text-sm font-semibold text-[#E6C55A] mb-4">Calculated Output</h2>

            {activeTab === 'pip' && (
              pipResult ? (
                <div className="space-y-4">
                  <div>
                    <div className="text-xs text-[#8E96A8]">Value Per Pip ({pipLots} lots)</div>
                    <div className="text-3xl font-mono font-semibold tabular-nums text-[#F1F2F6] mt-1">
                      {currencySymbol}
                      {formatPrice(pipResult.pipValueForLots, 2)}
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3 pt-3 border-t border-[#232733] text-xs">
                    <div>
                      <div className="text-[#8E96A8]">Total Move ({pipCount} pips)</div>
                      <div className="font-mono tabular-nums text-base font-semibold text-[#10B981] mt-1">
                        {currencySymbol}
                        {formatPrice(pipResult.totalMoveValue, 2)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[#8E96A8]">Contract Units</div>
                      <div className="font-mono tabular-nums text-base font-semibold text-[#F1F2F6] mt-1">
                        {pipResult.units.toLocaleString('en-US')}
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <p className="text-sm text-[#8E96A8]">Enter a valid reference price and lot size to calculate pip value.</p>
              )
            )}

            {activeTab === 'lot' && (
              lotResult ? (
                <div className="space-y-4">
                  <div>
                    <div className="text-xs text-[#8E96A8]">Recommended Standard Lots</div>
                    <div className="text-3xl font-mono font-semibold tabular-nums text-[#F1F2F6] mt-1">
                      {lotResult.standardLots.toFixed(2)} lots
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3 pt-3 border-t border-[#232733] text-xs">
                    <div>
                      <div className="text-[#8E96A8]">Capital At Risk</div>
                      <div className="font-mono tabular-nums text-base font-semibold text-[#EF4444] mt-1">
                        {currencySymbol}
                        {formatPrice(lotResult.riskAmount, 2)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[#8E96A8]">Mini / Micro Lots</div>
                      <div className="font-mono tabular-nums text-base font-semibold text-[#E6C55A] mt-1">
                        {lotResult.miniLots.toFixed(2)} / {lotResult.microLots.toFixed(1)}
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <p className="text-sm text-[#8E96A8]">Enter positive reference capital, risk %, and distance in pips.</p>
              )
            )}

            {activeTab === 'position' && (
              positionResult ? (
                <div className="space-y-4">
                  <div>
                    <div className="text-xs text-[#8E96A8]">
                      Calculated Units ({positionResult.direction} Scenario)
                    </div>
                    <div className="text-3xl font-mono font-semibold tabular-nums text-[#F1F2F6] mt-1">
                      {positionResult.units.toFixed(2)} units
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3 pt-3 border-t border-[#232733] text-xs">
                    <div>
                      <div className="text-[#8E96A8]">Max Risk</div>
                      <div className="font-mono tabular-nums text-base font-semibold text-[#EF4444] mt-1">
                        {currencySymbol}
                        {formatPrice(positionResult.riskAmount, 2)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[#8E96A8]">Notional Exposure</div>
                      <div className="font-mono tabular-nums text-base font-semibold text-[#F1F2F6] mt-1">
                        {currencySymbol}
                        {formatPrice(positionResult.notionalValue, 2)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[#8E96A8]">Stop Distance</div>
                      <div className="font-mono tabular-nums text-sm font-semibold text-[#D4D8E2] mt-1">
                        {formatPrice(positionResult.stopDistance, inst.decimals)} ({positionResult.stopDistancePercent.toFixed(2)}%)
                      </div>
                    </div>
                    <div>
                      <div className="text-[#8E96A8]">Effective Leverage</div>
                      <div className="font-mono tabular-nums text-sm font-semibold text-[#E6C55A] mt-1">
                        {positionResult.effectiveLeverage.toFixed(2)}x
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <p className="text-sm text-[#8E96A8]">Entry and Stop-Loss prices must be valid and distinct.</p>
              )
            )}

            {activeTab === 'rr' && (
              rrResult ? (
                rrResult.isValidSetup ? (
                  <div className="space-y-4">
                    <div>
                      <div className="text-xs text-[#8E96A8]">Risk-to-Reward Ratio</div>
                      <div className="text-3xl font-mono font-semibold tabular-nums text-[#E6C55A] mt-1">
                        1 : {rrResult.ratio.toFixed(2)}
                      </div>
                    </div>
                    <div className="w-full h-2.5 rounded-full overflow-hidden flex bg-[#161921]">
                      <div
                        className="bg-[#EF4444] h-full"
                        style={{ width: `${Math.max(10, 100 / (1 + rrResult.ratio))}%` }}
                      />
                      <div
                        className="bg-[#10B981] h-full"
                        style={{ width: `${Math.max(10, (rrResult.ratio / (1 + rrResult.ratio)) * 100)}%` }}
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-3 pt-2 border-t border-[#232733] text-xs">
                      <div>
                        <div className="text-[#8E96A8]">Projected Profit</div>
                        <div className="font-mono tabular-nums text-base font-semibold text-[#10B981] mt-1">
                          +{currencySymbol}
                          {formatPrice(rrResult.potentialProfit, 2)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[#8E96A8]">Projected Loss</div>
                        <div className="font-mono tabular-nums text-base font-semibold text-[#EF4444] mt-1">
                          -{currencySymbol}
                          {formatPrice(rrResult.potentialLoss, 2)}
                        </div>
                      </div>
                      <div className="col-span-2">
                        <div className="text-[#8E96A8]">Break-Even Win Rate Needed</div>
                        <div className="font-mono tabular-nums text-sm font-semibold text-[#F1F2F6] mt-0.5">
                          {rrResult.breakEvenWinRate.toFixed(1)}%
                        </div>
                      </div>
                    </div>
                  </div>
                ) : (
                  <p className="text-sm text-[#EF4444]">
                    Invalid {rrDirection} levels: for a {rrDirection} scenario, stop-loss must be{' '}
                    {rrDirection === 'long' ? 'below' : 'above'} entry and take-profit must be{' '}
                    {rrDirection === 'long' ? 'above' : 'below'} entry.
                  </p>
                )
              ) : (
                <p className="text-sm text-[#8E96A8]">Enter valid entry, stop-loss, and take-profit prices.</p>
              )
            )}
          </div>

          <p className="text-[11px] text-[#7E8699] mt-6 pt-3 border-t border-[#232733]">
            ROMANFX · PROFESSIONAL MARKET ANALYSIS · ANALYSIS ONLY — NO TRADING. Educational calculation only.
          </p>
        </div>
      </div>
    </div>
  );
}
