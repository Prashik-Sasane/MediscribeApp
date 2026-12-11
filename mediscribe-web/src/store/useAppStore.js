import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { authService } from '../services/authService';
import { appointmentService } from '../services/appointmentService';
import { cartService } from '../services/cartService';

export const useAppStore = create(
  persist(
    (set, get) => ({
      currentUser: null,
      token: null,
      appointments: [],
      doctorAppointments: [],
      cart: {},
      cartCount: 0,
      cartSubtotal: 0,
      cartEntries: [],
      cartTotals: { subtotal: 0, deliveryFee: 0, tax: 0, total: 0 },
      cartReady: false,
      cartError: null,
      bookedLabTests: [],
      lastPrescriptionText: '',
      authLoading: false,
      authError: null,

      role: 'patient',
      isDoctor: false,

      _updateUser: (user) => {
        set({
          currentUser: user,
          role: user?.role || 'patient',
          isDoctor: user?.role === 'doctor',
        });
      },

      _updateCartStats: (cart, totals = null) => {
        const entries = Object.values(cart);
        const count = entries.reduce((sum, entry) => sum + entry.quantity, 0);
        const subtotal = entries.reduce(
          (sum, entry) => sum + (entry.product?.price || 0) * entry.quantity,
          0
        );
        
        // Use provided totals or calculate simple local totals as fallback
        const finalTotals = totals || {
          subtotal: subtotal,
          deliveryFee: 0,
          tax: 0,
          total: subtotal
        };

        set({ 
          cart, 
          cartCount: count, 
          cartSubtotal: subtotal, 
          cartEntries: entries,
          cartTotals: finalTotals
        });
      },

      login: async (email, password) => {
        set({ authLoading: true, authError: null });
        try {
          const result = await authService.login(email, password);
          localStorage.setItem('mediscribe_token', result.token);
          localStorage.setItem('mediscribe_user', JSON.stringify(result.user));
          set({
            token: result.token,
            authLoading: false,
          });
          get()._updateUser(result.user);
          await get().loadAppointments();
          return true;
        } catch (error) {
          set({
            authError: error.response?.data?.message || 'Login failed.',
            authLoading: false,
          });
          return false;
        }
      },

      doctorLogin: async (email, password) => {
        set({ authLoading: true, authError: null });
        try {
          const result = await authService.doctorLogin(email, password);
          localStorage.setItem('mediscribe_token', result.token);
          localStorage.setItem('mediscribe_user', JSON.stringify(result.user));
          set({
            token: result.token,
            authLoading: false,
          });
          get()._updateUser(result.user);
          await get().loadDoctorAppointments();
          return true;
        } catch (error) {
          set({
            authError: error.response?.data?.message || 'Login failed.',
            authLoading: false,
          });
          return false;
        }
      },

      signup: async (name, email, password) => {
        set({ authLoading: true, authError: null });
        try {
          const result = await authService.signup(name, email, password);
          localStorage.setItem('mediscribe_token', result.token);
          localStorage.setItem('mediscribe_user', JSON.stringify(result.user));
          set({
            token: result.token,
            authLoading: false,
          });
          get()._updateUser(result.user);
          return true;
        } catch (error) {
          set({
            authError: error.response?.data?.message || 'Signup failed.',
            authLoading: false,
          });
          return false;
        }
      },

      doctorSignup: async (name, email, password, specialty, experience = 0, fee = 500, bio = '') => {
        set({ authLoading: true, authError: null });
        try {
          const result = await authService.doctorSignup(name, email, password, specialty, experience, fee, bio);
          localStorage.setItem('mediscribe_token', result.token);
          localStorage.setItem('mediscribe_user', JSON.stringify(result.user));
          set({
            token: result.token,
            authLoading: false,
          });
          get()._updateUser(result.user);
          return true;
        } catch (error) {
          set({
            authError: error.response?.data?.message || 'Signup failed.',
            authLoading: false,
          });
          return false;
        }
      },

      logout: () => {
        localStorage.removeItem('mediscribe_token');
        localStorage.removeItem('mediscribe_user');
        localStorage.removeItem('mediscribe-storage');
        set({
          token: null,
          appointments: [],
          doctorAppointments: [],
          bookedLabTests: [],
          authError: null,
        });
        get()._updateUser(null);
        get()._updateCartStats({});
      },

      updateUserProfile: (updates) => {
        const { currentUser } = get();
        if (!currentUser) return;
        const updatedUser = { ...currentUser, ...updates };
        localStorage.setItem('mediscribe_user', JSON.stringify(updatedUser));
        get()._updateUser(updatedUser);
      },

      loadAppointments: async () => {
        const { token } = get();
        if (!token) return;
        try {
          const appointments = await appointmentService.fetchMine();
          set({ appointments });
        } catch (error) {
          console.error('Failed to load appointments:', error);
        }
      },

      loadDoctorAppointments: async () => {
        const { token } = get();
        if (!token) return;
        try {
          const appointments = await appointmentService.fetchDoctorAppointments();
          set({ doctorAppointments: appointments });
        } catch (error) {
          console.error('Failed to load doctor appointments:', error);
        }
      },

      bookAppointment: async (appointment) => {
        const { token, appointments } = get();
        try {
          if (token && appointment.doctorId) {
            const result = await appointmentService.book({
              doctorId: appointment.doctorId,
              dateLabel: appointment.dateLabel,
              timeLabel: appointment.timeLabel,
              type: appointment.type,
              location: appointment.location,
            });
            if (result) {
              set({ appointments: [result, ...appointments] });
              return true;
            }
            return false;
          }
          set({ appointments: [appointment, ...appointments] });
          return true;
        } catch (error) {
          console.error('Failed to book appointment:', error);
          return false;
        }
      },

      cancelAppointment: async (appointmentId) => {
        const { token } = get();
        if (!token) return false;
        try {
          const ok = await appointmentService.updateStatus(appointmentId, 'cancelled');
          if (ok) await get().loadAppointments();
          return ok;
        } catch (error) {
          return false;
        }
      },

      setPrescriptionText: (text) => {
        set({ lastPrescriptionText: text.trim() });
      },

      addToCart: (product) => {
        const { cart } = get();
        const existing = cart[product.id];
        const quantity = (existing?.quantity || 0) + 1;
        if (product.stock != null && quantity > product.stock) {
          set({ cartError: `Only ${product.stock} available for ${product.name}.` });
          return Promise.resolve(false);
        }
        const nextCart = { ...cart, [product.id]: { product: existing?.product || product, quantity } };
        get()._updateCartStats(nextCart);
        set({ cartError: null });
        if (!get().token || !/^[a-f\d]{24}$/i.test(product.id)) return Promise.resolve(true);
        return cartService.setQuantity(product.id, quantity).then((savedCart) => {
          get()._updateCartStats(savedCart.entries, savedCart.totals);
          return true;
        }).catch((error) => {
          const message = error.response?.data?.message || (error.response ? `Cart API request failed (${error.response.status}).` : 'Could not reach the pharmacy server. Check the API URL and backend connection.');
          get()._updateCartStats(cart);
          set({ cartError: message });
          return false;
        });
      },

      removeFromCart: (productId) => {
        const { cart } = get();
        const newCart = { ...cart };
        delete newCart[productId];
        get()._updateCartStats(newCart);
        if (get().token && /^[a-f\d]{24}$/i.test(productId)) {
          cartService.remove(productId).then((savedCart) => get()._updateCartStats(savedCart.entries, savedCart.totals)).catch((error) => {
            set({ cartError: error.response?.data?.message || 'Could not remove this item.' });
            get().loadCart();
          });
        }
      },

      updateQuantity: (productId, quantity) => {
        const { cart } = get();
        const entry = cart[productId];
        if (!entry) return;
        if (quantity > (entry.product.stock ?? Infinity)) {
          set({ cartError: `Only ${entry.product.stock} available for ${entry.product.name}.` });
          return;
        }
        const newCart = { ...cart };
        if (quantity <= 0) {
          delete newCart[productId];
        } else {
          newCart[productId] = { ...entry, quantity };
        }
        get()._updateCartStats(newCart);
        if (get().token && /^[a-f\d]{24}$/i.test(productId)) {
          const request = quantity <= 0 ? cartService.remove(productId) : cartService.setQuantity(productId, quantity);
          request.then((savedCart) => get()._updateCartStats(savedCart.entries, savedCart.totals)).catch((error) => {
            set({ cartError: error.response?.data?.message || 'Could not update your cart.' });
            get().loadCart();
          });
        }
      },

      clearCart: () => {
        get()._updateCartStats({}, { subtotal: 0, deliveryFee: 0, tax: 0, total: 0 });
        if (get().token) cartService.clear().catch((error) => set({ cartError: error.response?.data?.message || 'Cart could not be synced.' }));
      },

      loadCart: async () => {
        if (!get().token) {
          get()._updateCartStats({}, { subtotal: 0, deliveryFee: 0, tax: 0, total: 0 });
          set({ cartReady: true });
          return;
        }
        try {
          const cart = await cartService.fetchCart();
          get()._updateCartStats(cart.entries, cart.totals);
          set({ cartReady: true, cartError: null });
        } catch (error) {
          set({ cartReady: true, cartError: error.response?.data?.message || 'Could not load your saved cart.' });
        }
      },

      bookLabTest: (test) => {
        const { bookedLabTests } = get();
        const alreadyBooked = bookedLabTests.some((t) => t.id === test.id);
        if (!alreadyBooked) {
          set({ bookedLabTests: [test, ...bookedLabTests] });
        }
      },

      clearAuthError: () => {
        set({ authError: null });
      },
    }),
    {
      name: 'mediscribe-storage',
      partialize: (state) => ({
        currentUser: state.currentUser,
        token: state.token,
        cart: state.cart,
        bookedLabTests: state.bookedLabTests,
      }),
      onRehydrateStorage: () => (state) => {
        if (state) {
          state._updateUser(state.currentUser);
          state._updateCartStats(state.cart || {});
        }
      },
    }
  )
);

export default useAppStore;
