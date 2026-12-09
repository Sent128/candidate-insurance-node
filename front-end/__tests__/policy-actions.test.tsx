import { render, screen } from '@testing-library/react';
import { PolicyActions } from '@/app/policies/_components/policy-actions';
import { Policy } from '@/lib/types';

const basePolicy: Policy = {
  id: 'p1',
  customerId: 'c1',
  policyNumber: 'POL-2026-000001',
  productType: 'Life',
  sumInsured: 100000,
  premium: 5000,
  startDate: '2026-01-01T00:00:00Z',
  endDate: '2027-01-01T00:00:00Z',
  status: 'Draft'
};

function renderActions(status: Policy['status']) {
  return render(
    <PolicyActions
      policy={{ ...basePolicy, status }}
      onDelete={jest.fn()}
      onActivate={jest.fn()}
      onCancel={jest.fn()}
    />
  );
}

describe('PolicyActions', () => {
  it('shows Edit, Activate, Cancel, Delete for Draft', () => {
    renderActions('Draft');
    expect(screen.getByRole('link', { name: /edit/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /activate/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /cancel/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /delete/i })).toBeInTheDocument();
  });

  it('shows only Cancel for Active', () => {
    renderActions('Active');
    expect(screen.queryByRole('link', { name: /edit/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /activate/i })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /cancel/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /delete/i })).not.toBeInTheDocument();
  });

  it('shows no actions for Cancelled', () => {
    renderActions('Cancelled');
    expect(screen.queryByRole('link', { name: /edit/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /activate/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /cancel/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /delete/i })).not.toBeInTheDocument();
  });
});
