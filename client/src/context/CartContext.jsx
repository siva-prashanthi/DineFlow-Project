import { useEffect, useMemo, useState } from 'react';
import { CartContext } from './contexts';

export function CartProvider({ children }) {
  const [items, setItems] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('dineflow_cart') || '[]');
    } catch {
      return [];
    }
  });

  const [selectedTableNumber, setSelectedTableNumber] = useState(() => {
    return localStorage.getItem('dineflow_table_number') || '';
  });

  useEffect(() => {
    localStorage.setItem('dineflow_cart', JSON.stringify(items));
  }, [items]);

  useEffect(() => {
    if (selectedTableNumber) {
      localStorage.setItem('dineflow_table_number', String(selectedTableNumber));
    } else {
      localStorage.removeItem('dineflow_table_number');
    }
  }, [selectedTableNumber]);

  const addItem = (menuItem) => {
    setItems((prev) => {
      const existing = prev.find((i) => i.menuItemId === menuItem._id);
      if (existing) {
        return prev.map((i) =>
          i.menuItemId === menuItem._id ? { ...i, qty: i.qty + 1 } : i
        );
      }
      return [
        ...prev,
        {
          menuItemId: menuItem._id,
          name: menuItem.name,
          price: Number(menuItem.price),
          imageUrl: menuItem.imageUrl || '',
          qty: 1,
          note: '',
        },
      ];
    });
  };

  const updateQty = (menuItemId, nextQty) => {
    if (nextQty <= 0) {
      setItems((prev) => prev.filter((i) => i.menuItemId !== menuItemId));
      return;
    }
    setItems((prev) =>
      prev.map((i) => (i.menuItemId === menuItemId ? { ...i, qty: nextQty } : i))
    );
  };

  const updateItemNote = (menuItemId, note) => {
    setItems((prev) =>
      prev.map((i) => (i.menuItemId === menuItemId ? { ...i, note } : i))
    );
  };

  const removeItem = (menuItemId) => {
    setItems((prev) => prev.filter((i) => i.menuItemId !== menuItemId));
  };

  const clearCart = () => setItems([]);

  const subtotal = useMemo(
    () => items.reduce((sum, item) => sum + item.price * item.qty, 0),
    [items]
  );

  const itemCount = useMemo(
    () => items.reduce((sum, item) => sum + item.qty, 0),
    [items]
  );

  return (
    <CartContext.Provider
      value={{
        items,
        itemCount,
        subtotal,
        selectedTableNumber,
        setSelectedTableNumber,
        addItem,
        updateQty,
        updateItemNote,
        removeItem,
        clearCart,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}
