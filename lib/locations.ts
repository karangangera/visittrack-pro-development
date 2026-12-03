export const LOCATION_DATA: Record<string, Record<string, string[]>> = {
  India: {
    Maharashtra: ['Mumbai', 'Pune', 'Nagpur', 'Nashik', 'Thane', 'Aurangabad'],
    Karnataka: ['Bengaluru', 'Mysuru', 'Mangaluru', 'Hubballi', 'Belagavi'],
    Delhi: ['New Delhi', 'North Delhi', 'South Delhi', 'Dwarka', 'Rohini'],
    Gujarat: ['Ahmedabad', 'Surat', 'Vadodara', 'Rajkot', 'Gandhinagar'],
    'Tamil Nadu': ['Chennai', 'Coimbatore', 'Madurai', 'Tiruchirappalli', 'Salem'],
    Telangana: ['Hyderabad', 'Warangal', 'Nizamabad', 'Karimnagar'],
    'Uttar Pradesh': ['Noida', 'Lucknow', 'Kanpur', 'Ghaziabad', 'Agra', 'Varanasi'],
    Haryana: ['Gurugram', 'Faridabad', 'Panipat', 'Ambala', 'Karnal'],
    Rajasthan: ['Jaipur', 'Jodhpur', 'Udaipur', 'Kota', 'Ajmer'],
    'West Bengal': ['Kolkata', 'Howrah', 'Siliguri', 'Durgapur'],
    Kerala: ['Kochi', 'Thiruvananthapuram', 'Kozhikode', 'Thrissur'],
    Punjab: ['Chandigarh', 'Ludhiana', 'Amritsar', 'Jalandhar'],
    'Madhya Pradesh': ['Indore', 'Bhopal', 'Gwalior', 'Jabalpur'],
  },
  'United States': {
    California: ['San Francisco', 'Los Angeles', 'San Diego', 'San Jose'],
    'New York': ['New York City', 'Buffalo', 'Rochester', 'Albany'],
    Texas: ['Austin', 'Dallas', 'Houston', 'San Antonio'],
    Washington: ['Seattle', 'Bellevue', 'Tacoma'],
    Illinois: ['Chicago', 'Naperville', 'Evanston'],
  },
  'United Kingdom': {
    England: ['London', 'Manchester', 'Birmingham', 'Leeds', 'Bristol'],
    Scotland: ['Edinburgh', 'Glasgow', 'Aberdeen'],
    Wales: ['Cardiff', 'Swansea'],
  },
  'United Arab Emirates': {
    Dubai: ['Dubai', 'Jebel Ali', 'Deira'],
    'Abu Dhabi': ['Abu Dhabi', 'Al Ain'],
    Sharjah: ['Sharjah'],
  },
  Singapore: {
    Singapore: ['Central Region', 'East Region', 'North Region', 'West Region'],
  },
  Canada: {
    Ontario: ['Toronto', 'Ottawa', 'Mississauga'],
    'British Columbia': ['Vancouver', 'Victoria'],
    Quebec: ['Montreal', 'Quebec City'],
  },
  Australia: {
    'New South Wales': ['Sydney', 'Newcastle'],
    Victoria: ['Melbourne', 'Geelong'],
    Queensland: ['Brisbane', 'Gold Coast'],
  },
}

export function getCountries(): string[] {
  return Object.keys(LOCATION_DATA)
}

export function getStates(country: string): string[] {
  return country && LOCATION_DATA[country] ? Object.keys(LOCATION_DATA[country]) : []
}

export function getCities(country: string, state: string): string[] {
  return country && state && LOCATION_DATA[country]?.[state] ? LOCATION_DATA[country][state] : []
}
