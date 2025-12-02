# Frontend Migration Guide: Smart API System

## 🚀 **What We've Built**

A smart caching system that automatically handles backend IP changes without requiring frontend redeployment.

## 🔄 **Migration Steps**

### **Option 1: Use SmartApiService (Recommended)**

Replace direct API calls with the smart service:

```typescript
// ❌ OLD WAY (hardcoded IPs)
import { API_ENDPOINTS } from '../config/api'
const response = await fetch(`${API_ENDPOINTS.login}`, {...})

// ✅ NEW WAY (smart caching)
import SmartApiService from '../services/smartApiService'
const data = await SmartApiService.login(credentials)
```

### **Option 2: Use smartAPI Directly**

For custom implementations:

```typescript
import { smartAPI } from '../config/smartApi'

// GET request
const response = await smartAPI.get('/api/resumes')

// POST request
const response = await smartAPI.post('/api/auth/login', data)

// PUT request
const response = await smartAPI.put('/api/resumes/123', data)

// DELETE request
const response = await smartAPI.delete('/api/resumes/123')
```

## 🎯 **Available Smart API Methods**

### **Authentication**
- `SmartApiService.login(credentials)`
- `SmartApiService.register(userData)`
- `SmartApiService.verifyToken(token)`

### **Resumes**
- `SmartApiService.getResumes(token)`
- `SmartApiService.getResume(id, token)`
- `SmartApiService.createResume(formData, token)`
- `SmartApiService.updateResume(id, data, token)`
- `SmartApiService.deleteResume(id, token)`
- `SmartApiService.parseResume(formData, token)`

### **Job Applications**
- `SmartApiService.getJobApplications(token)`
- `SmartApiService.createJobApplication(data, token)`
- `SmartApiService.updateJobApplication(id, data, token)`
- `SmartApiService.deleteJobApplication(id, token)`

### **System**
- `SmartApiService.healthCheck()`
- `SmartApiService.getBackendIP()`

## 🔧 **How Smart Caching Works**

1. **IP Fetching**: Gets backend IP from `/api/config/backend-ip`
2. **Caching**: Stores IP for 15 minutes
3. **Auto-refresh**: Refreshes IP if API calls fail
4. **Fallback**: Uses cached IP if refresh fails
5. **Zero downtime**: No manual intervention needed

## 📱 **Testing the System**

Use the `SmartAPIDemo` component to test:
- Cache status
- API connectivity
- IP refresh functionality
- Fallback behavior

## 🚨 **Important Notes**

- **Token Required**: Most endpoints need authentication token
- **Error Handling**: All methods include proper error handling
- **TypeScript**: Full TypeScript support included
- **Backward Compatible**: Legacy endpoints still work during migration

## 🔄 **Migration Priority**

1. **High Priority**: Authentication, Resume management
2. **Medium Priority**: Job applications
3. **Low Priority**: Utility endpoints

## ✅ **Benefits After Migration**

- **No more hardcoded IPs**
- **Automatic backend discovery**
- **Zero-downtime deployments**
- **Better error handling**
- **Consistent API interface**
