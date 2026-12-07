import { createSlice, type PayloadAction } from '@reduxjs/toolkit';
import type { Turf } from '../../types/venue';

interface TurfState {
  turfs: Turf[];
  loading: boolean;
  error: string | null;
}

const initialState: TurfState = {
  turfs: [],
  loading: false,
  error: null,
};

const turfSlice = createSlice({
  name: 'turf',
  initialState,
  reducers: {
    setTurfs: (state, action: PayloadAction<Turf[]>) => {
      state.turfs = action.payload;
    },
    setLoading: (state, action: PayloadAction<boolean>) => {
      state.loading = action.payload;
    },
  },
});

// Unused actions removed
export default turfSlice.reducer;
