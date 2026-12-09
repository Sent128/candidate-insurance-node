import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import CustomerForm from '@/app/customers/_components/customer-form';

describe('CustomerForm', () => {
  it('shows validation errors when submitting invalid data', async () => {
    const onSubmit = jest.fn();
    render(<CustomerForm submitLabel="Create Customer" onSubmit={onSubmit} />);

    fireEvent.click(screen.getByRole('button', { name: /create customer/i }));

    expect(await screen.findByText(/national id must be 13 digits/i)).toBeInTheDocument();
    expect(screen.getAllByText(/^required$/i).length).toBeGreaterThan(0);
    expect(screen.getByText(/invalid email/i)).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('submits correct payload when form is valid', async () => {
    const onSubmit = jest.fn().mockResolvedValue(undefined);
    render(<CustomerForm submitLabel="Create Customer" onSubmit={onSubmit} />);

    fireEvent.change(screen.getByLabelText(/national id/i), { target: { value: '1234567890123' } });
    fireEvent.change(screen.getByLabelText(/first name/i), { target: { value: 'John' } });
    fireEvent.change(screen.getByLabelText(/last name/i), { target: { value: 'Doe' } });
    fireEvent.change(screen.getByLabelText(/date of birth/i), { target: { value: '1990-01-01' } });
    fireEvent.change(screen.getByLabelText(/email/i), { target: { value: 'john@example.com' } });
    fireEvent.change(screen.getByLabelText(/phone/i), { target: { value: '0812345678' } });

    fireEvent.click(screen.getByRole('button', { name: /create customer/i }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit).toHaveBeenCalledWith({
      nationalId: '1234567890123',
      firstName: 'John',
      lastName: 'Doe',
      dateOfBirth: '1990-01-01',
      email: 'john@example.com',
      phone: '0812345678'
    });
  });
});
