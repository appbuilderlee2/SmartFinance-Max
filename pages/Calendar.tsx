import { CategoryArt } from '../components/CategoryArt';

import { parseDate, toLocalYMD } from '../utils/date';
import React, { useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronLeft, ChevronRight, X, Plus } from 'lucide-react';
import { useLedger, useData } from '../contexts/DataContext';
import { financialAgenda } from '../utils/financialAgenda';
import { loadCycles } from '../utils/creditCardCycleStorage';
import { Currency, TransactionType } from '../types';
import { formatMoney, formatMoneyNumber, fromMinorUnits, toMinorUnits } from '../utils/money';
import { loadPreferences } from '../utils/preferences';

const Calendar: React.FC = () => {
    const navigate = useNavigate();
    const { transactions, currency, getCategory, byMonth } = useLedger();
    const { subscriptions, walletItems, creditCards } = useData();
    const [visibleMonth, setVisibleMonth] = useState(() => {
        const today = new Date();
        return today.getFullYear() * 12 + today.getMonth();
    });
    const [selectedDay, setSelectedDay] = useState<number | null>(null);

    const year = Math.floor(visibleMonth / 12);
    const month = visibleMonth % 12;
    const yearsWindow = useMemo(() => {
        const base = new Date().getFullYear();
        return Array.from({ length: 50 }, (_, i) => base - 19 + i); // past 19 yrs + current + ~30 future yrs
    }, []);
    const monthsList = Array.from({ length: 12 }, (_, i) => i);

    // Get first day of month and number of days
    const firstDayOfMonth = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const agenda = financialAgenda(subscriptions, walletItems, transactions, creditCards, loadCycles(), toLocalYMD(new Date(year, month, 1)), toLocalYMD(new Date(year, month + 1, 0)));
    const visibleAgenda = agenda.filter(event => selectedDay === null || Number(event.date.slice(-2)) === selectedDay);

    // Build the selected month's calendar, summary and transaction list in one pass.
    // Keeping these values in one snapshot prevents the summary from doing separate
    // work after the calendar has already moved to a new month.
    const monthView = useMemo(() => {
        const dailyMinorTotals: { [day: number]: { income: number; expense: number } } = {};
        const totalMinor = { income: 0, expense: 0 };
        const monthTransactions = [] as typeof transactions;
        let hasOtherCurrencies = false;

        for (const tx of byMonth.get(`${year}-${month}`) || []) {
            const txDate = parseDate(tx.date)!;
            if (!txDate || txDate.getFullYear() !== year || txDate.getMonth() !== month) continue;

            const txCurrency = (tx.currency as Currency) || currency;
            if (txCurrency !== currency) {
                hasOtherCurrencies = true;
                continue;
            }

            monthTransactions.push(tx);
            const day = txDate.getDate();
            const dayTotal = dailyMinorTotals[day] ?? { income: 0, expense: 0 };
            const amount = toMinorUnits(tx.amount, currency);
            if (tx.type === TransactionType.EXPENSE) {
                dayTotal.expense += amount;
                totalMinor.expense += amount;
            } else {
                dayTotal.income += amount;
                totalMinor.income += amount;
            }
            dailyMinorTotals[day] = dayTotal;
        }

        monthTransactions.sort((a, b) => (parseDate(b.date)?.getTime() || 0) - (parseDate(a.date)?.getTime() || 0));

        const dailyTotals = Object.fromEntries(
            Object.entries(dailyMinorTotals).map(([day, value]) => [day, {
                income: fromMinorUnits(value.income, currency),
                expense: fromMinorUnits(value.expense, currency),
            }])
        );

        return {
            dailyTotals,
            monthlyTotals: {
                income: fromMinorUnits(totalMinor.income, currency),
                expense: fromMinorUnits(totalMinor.expense, currency),
            },
            monthlyTransactions: monthTransactions,
            hasOtherCurrenciesThisMonth: hasOtherCurrencies,
        };
    }, [transactions, byMonth, year, month, currency]);

    const { dailyTotals, monthlyTotals, monthlyTransactions, hasOtherCurrenciesThisMonth } = monthView;

    // Transactions for selected day
    const selectedDayTransactions = useMemo(() => {
        if (selectedDay === null) return [];
        return monthlyTransactions.filter(tx => {
            const txDate = parseDate(tx.date)!;
            return txDate.getDate() === selectedDay;
        });
    }, [monthlyTransactions, selectedDay]);

    // Display transactions based on selection
    const displayTransactions = selectedDay !== null ? selectedDayTransactions : monthlyTransactions;
    const prevMonth = () => {
        setVisibleMonth(previous => previous - 1);
        setSelectedDay(null);
    };

    const nextMonth = () => {
        setVisibleMonth(previous => previous + 1);
        setSelectedDay(null);
    };

    const clearSelection = () => {
        setSelectedDay(null);
    };

    const weekStartsOn = loadPreferences().weekStartsOn;
    const weekDays = weekStartsOn === 1 ? ['一', '二', '三', '四', '五', '六', '日'] : ['日', '一', '二', '三', '四', '五', '六'];

    const renderCalendarDays = () => {
        const days = [];

        // Empty cells for days before the first day of month
        const leadingDays = (firstDayOfMonth - weekStartsOn + 7) % 7;
        for (let i = 0; i < leadingDays; i++) {
            days.push(<div key={`empty-${i}`} className="h-12" />);
        }

        // Days of the month
        for (let day = 1; day <= daysInMonth; day++) {
            const dayData = dailyTotals[day];
            const hasExpense = dayData?.expense > 0;
            const hasIncome = dayData?.income > 0;
            const isSelected = selectedDay === day;
            const isToday = new Date().getDate() === day &&
                new Date().getMonth() === month &&
                new Date().getFullYear() === year;

            days.push(
                <button
                    key={day}
                    onClick={(e) => { e.stopPropagation(); setSelectedDay(day); }}
                    aria-pressed={isSelected}
                    aria-current={isToday ? 'date' : undefined}
                    className="sf-calendar-day"
                >
                    <span className="sf-day-number">{day}</span>
                    {agenda.some(event => Number(event.date.slice(-2)) === day) && <span aria-label="有扣款或到期事項" className="w-1 h-1 bg-primary rounded-full" />}
                    {(hasExpense || hasIncome) && (
                        <div className="flex flex-col items-center mt-0.5 space-y-0.5 leading-tight max-w-[64px] text-center">
                            {hasExpense && (
                                <span className="text-[10px] text-red-400 truncate w-full">
                                    -{formatMoneyNumber(dayData?.expense || 0, currency)}
                                </span>
                            )}
                            {hasIncome && (
                                <span className="text-[10px] text-emerald-400 truncate w-full">
                                    +{formatMoneyNumber(dayData?.income || 0, currency)}
                                </span>
                            )}
                        </div>
                    )}
                </button>
            );
        }

        return days;
    };

    return (
        <div className="sf-calendar-page min-h-screen pb-24 pt-safe-top">
            <header className="sf-page-header">
                <h1 className="sf-page-title">月曆</h1>
                <div className="flex items-center gap-2">
                    <button className="sf-today-button" onClick={() => { const today = new Date(); setVisibleMonth(today.getFullYear() * 12 + today.getMonth()); setSelectedDay(null); }}>今天</button>
                    <button className="sf-add-button" aria-label="新增帳目" onClick={() => navigate('/add')}><Plus size={22} /></button>
                </div>
            </header>
            {/* Header */}
            <div className="sf-month-toolbar flex justify-between items-center">
                <button onClick={prevMonth} aria-label="上個月" className="p-2 text-primary">
                    <ChevronLeft size={24} />
                </button>
                <div className="flex items-center gap-2 w-48">
                    <select
                        aria-label="年份"
                        value={year}
                        onChange={(e) => { setVisibleMonth(Number(e.target.value) * 12 + month); setSelectedDay(null); }}
                        className="sf-control text-white text-sm rounded-lg px-3 py-1 flex-1"
                    >
                        {yearsWindow.map(y => (
                            <option key={y} value={y}>{y} 年</option>
                        ))}
                    </select>
                    <select
                        aria-label="月份"
                        value={month}
                        onChange={(e) => { setVisibleMonth(year * 12 + Number(e.target.value)); setSelectedDay(null); }}
                        className="sf-control text-white text-sm rounded-lg px-3 py-1 flex-1"
                    >
                        {monthsList.map(m => (
                            <option key={m} value={m}>{m + 1} 月</option>
                        ))}
                    </select>
                </div>
                <button onClick={nextMonth} aria-label="下個月" className="p-2 text-primary">
                    <ChevronRight size={24} />
                </button>
            </div>

            {/* Monthly Summary */}
            <div className="px-4 mb-4">
                {hasOtherCurrenciesThisMonth && (
                    <div className="sf-panel p-3 text-xs text-gray-300 mb-3">
                        本頁統計以 {currency} 計算，已排除其他幣別交易。
                    </div>
                )}
                <div
                    key={visibleMonth}
                    data-month-key={`${year}-${String(month + 1).padStart(2, '0')}`}
                    className="sf-month-summary"
                    aria-live="polite"
                    aria-atomic="true"
                >
                    <h3 className="sr-only">{year}年{month + 1}月摘要</h3>
                    <p className="sf-summary-label">本月結餘</p>
                    <p className="sf-summary-balance">{formatMoney(fromMinorUnits(toMinorUnits(monthlyTotals.income, currency) - toMinorUnits(monthlyTotals.expense, currency), currency), currency)}</p>
                    <div className="sf-summary-breakdown grid grid-cols-2 gap-4">
                        <div>
                            <p className="text-xs text-gray-500">本月收入</p>
                            <p className="text-lg font-semibold text-green-500">
                                +{formatMoney(monthlyTotals.income, currency)}
                            </p>
                        </div>
                        <div>
                            <p className="text-xs text-gray-500">本月支出</p>
                            <p className="text-lg font-semibold text-red-500">
                                -{formatMoney(monthlyTotals.expense, currency)}
                            </p>
                        </div>
                    </div>
                </div>
            </div>

            {/* Calendar Grid */}
            <div className="sf-calendar-grid">
                {/* Week day headers */}
                <div className="grid grid-cols-7 gap-1 mb-2">
                    {weekDays.map(day => (
                        <div key={day} className="text-center text-xs text-gray-500 py-2">
                            {day}
                        </div>
                    ))}
                </div>

                {/* Calendar days */}
                <div
                    className="grid grid-cols-7 gap-1"
                    onClick={() => setSelectedDay(null)}
                >
                    {renderCalendarDays()}
                </div>
            </div>

            {/* Transaction Details */}
            {visibleAgenda.length > 0 && <section className="px-4 mb-4"><div className="sf-panel p-4"><h3 className="text-sm text-gray-400 mb-2">扣款及到期事項</h3>{visibleAgenda.map(event => <button key={event.id} onClick={() => navigate(event.path)} className="w-full flex justify-between gap-3 py-3 text-left border-b border-white/10"><span className="min-w-0 break-words">{event.name}<small className="block text-gray-400">{event.label}</small></span><span className="text-sm shrink-0">{event.date.slice(5)}</span></button>)}</div></section>}
            <div className="px-4">
                <div className="sf-panel p-4">
                    <div className="flex justify-between items-center mb-3">
                        <h3 className="text-sm text-gray-400">
                            {selectedDay !== null
                                ? `${month + 1}月${selectedDay}日 明細`
                                : `${month + 1}月 全月明細`}
                        </h3>
                        {selectedDay !== null && (
                            <button onClick={clearSelection} aria-label="顯示全月明細" className="sf-icon-button text-gray-500 hover:text-white">
                                <X size={16} />
                            </button>
                        )}
                    </div>
                    {displayTransactions.length === 0 ? (
                        <div className="sf-empty-state"><p>無記錄</p><p className="text-sm">在這裡查看每日收支</p><button className="sf-today-button" onClick={() => navigate('/add')}>新增帳目</button></div>
                    ) : (
                        <div className="space-y-2 overflow-y-auto">
                            {displayTransactions.map(tx => {
                                const category = getCategory(tx.categoryId);
                                return (
                                    <div
                                        key={tx.id}
                                        onClick={() => navigate(`/view/${tx.id}`)}
                                        className="flex justify-between items-center py-2 cursor-pointer hover:bg-surface/80 rounded-lg px-2"
                                    >
                                        <div className="flex items-center gap-2">
                                            {selectedDay === null && (
                                                <span className="text-xs text-gray-500 w-8">
                                                    {parseDate(tx.date)!.getDate()}日
                                                </span>
                                            )}
                                            {category && (
                                                <div className={`sf-category-tile w-8 h-8 rounded-full ${category.color} flex items-center justify-center text-xs`}>
                                                    <CategoryArt label={category.name} icon={category.icon} size={14} />
                                                </div>
                                            )}
                                            <span className="text-white text-sm">{category?.name || '未分類'}</span>
                                        </div>
                                        <span className={`font-semibold ${tx.type === TransactionType.EXPENSE ? 'text-red-500' : 'text-green-500'}`}>
                                            {tx.type === TransactionType.EXPENSE ? '-' : '+'}{formatMoney(tx.amount, currency)}
                                        </span>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
};

export default Calendar;
