// SalesFunnelChart Component Tests
// Tests: funnel rendering, conversion rates, loading, empty state

import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { SalesFunnelChart } from '../components/SalesFunnelChart';
import type { SalesFunnelData } from '../types/dashboard-ui';

const mockFunnel: SalesFunnelData = {
  new: 100,
  contacted: 70,
  qualified: 40,
  visitScheduled: 25,
  negotiation: 15,
  won: 8,
  lost: 7,
};

describe('SalesFunnelChart', () => {
  it('renders funnel chart with data', () => {
    render(<SalesFunnelChart funnel={mockFunnel} loading={false} />);
    expect(screen.getByText('قیف فروش')).toBeInTheDocument();
    expect(screen.getByText('جدید')).toBeInTheDocument();
    expect(screen.getByText('تبدیل شده')).toBeInTheDocument();
  });

  it('renders funnel counts', () => {
    render(<SalesFunnelChart funnel={mockFunnel} loading={false} />);
    // toPersianDigits converts numbers to Persian digits
    expect(screen.getByText('۱۰۰')).toBeInTheDocument();
    expect(screen.getByText('۸')).toBeInTheDocument();
  });

  it('shows loading skeleton when loading', () => {
    const { container } = render(<SalesFunnelChart funnel={null} loading={true} />);
    const skeletons = container.querySelectorAll('[class*="animate-pulse"]');
    expect(skeletons.length).toBeGreaterThan(0);
  });

  it('returns null when funnel is null', () => {
    const { container } = render(<SalesFunnelChart funnel={null} loading={false} />);
    expect(container.innerHTML).toBe('');
  });
});
