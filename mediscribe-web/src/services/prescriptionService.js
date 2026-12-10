import apiClient from './apiClient';

export const prescriptionService = {
  analyzePrescription: async (imageFile) => {
    const formData = new FormData(); formData.append('image', imageFile);
    const { data } = await apiClient.post('/prescription/analyze', formData, { headers: { 'Content-Type': 'multipart/form-data' } });
    return data;
  },
  analyzeText: async (text) => (await apiClient.post('/prescription/analyze-text', { text })).data,
  fetchHistory: async () => (await apiClient.get('/prescription/history')).data.prescriptions || [],
  fetchPharmacyMine: async () => (await apiClient.get('/prescriptions/pharmacy/mine')).data.prescriptions || [],
  uploadPharmacy: async (file) => {
    const form = new FormData(); form.append('prescription', file);
    return (await apiClient.post('/prescriptions/pharmacy', form, { headers: { 'Content-Type': 'multipart/form-data' } })).data.prescription;
  },
};

export default prescriptionService;
