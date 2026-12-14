import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { Food, Meal, MealItem } from './meals';

const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

export type FoodInput = Pick<Food, 'name' | 'carbs' | 'portionLabel'>;
export type MealInput = { name: string; items: MealItem[] };

type State = {
  foods: Food[];
  meals: Meal[];
  addFood: (f: FoodInput) => string;
  updateFood: (id: string, f: FoodInput) => void;
  /** Also takes the food out of meals; a meal left empty is removed. */
  removeFood: (id: string) => void;
  addMeal: (m: MealInput) => void;
  updateMeal: (id: string, m: MealInput) => void;
  removeMeal: (id: string) => void;
  markUsed: (ids: string[], at: string) => void;
};

export const useMeals = create<State>()(
  persist(
    (set, get) => ({
      foods: [],
      meals: [],
      addFood: (f) => {
        const id = uid();
        set({ foods: [...get().foods, { ...f, id, uses: 0 }] });
        return id;
      },
      updateFood: (id, f) => set({ foods: get().foods.map((x) => (x.id === id ? { ...x, ...f } : x)) }),
      removeFood: (id) =>
        set({
          foods: get().foods.filter((x) => x.id !== id),
          meals: get()
            .meals.map((m) => ({ ...m, items: m.items.filter((i) => i.foodId !== id) }))
            .filter((m) => m.items.length),
        }),
      addMeal: (m) => set({ meals: [...get().meals, { ...m, id: uid(), uses: 0 }] }),
      updateMeal: (id, m) => set({ meals: get().meals.map((x) => (x.id === id ? { ...x, ...m } : x)) }),
      removeMeal: (id) => set({ meals: get().meals.filter((x) => x.id !== id) }),
      markUsed: (ids, at) => {
        const bump = <T extends Food | Meal>(x: T): T => (ids.includes(x.id) ? { ...x, uses: x.uses + 1, lastUsed: at } : x);
        set({ foods: get().foods.map(bump), meals: get().meals.map(bump) });
      },
    }),
    { name: 'remeed-meals', storage: createJSONStorage(() => AsyncStorage) },
  ),
);
