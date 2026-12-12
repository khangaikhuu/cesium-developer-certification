"""EPA AQI for PM2.5 (24-hour breakpoints)."""

# (c_low, c_high, i_low, i_high, category, color)
_BREAKPOINTS = [
    (0.0, 12.0, 0, 50, "Good", "#00e400"),
    (12.1, 35.4, 51, 100, "Moderate", "#ffff00"),
    (35.5, 55.4, 101, 150, "Unhealthy for Sensitive Groups", "#ff7e00"),
    (55.5, 150.4, 151, 200, "Unhealthy", "#ff0000"),
    (150.5, 250.4, 201, 300, "Very Unhealthy", "#8f3f97"),
    (250.5, 500.4, 301, 500, "Hazardous", "#7e0023"),
]


def pm25_to_aqi(value):
    """Return {aqi, category, color} for a PM2.5 concentration (µg/m³), or None."""
    if value is None:
        return None
    for c_low, c_high, i_low, i_high, category, color in _BREAKPOINTS:
        if c_low <= value <= c_high:
            aqi = round((i_high - i_low) / (c_high - c_low) * (value - c_low) + i_low)
            return {"aqi": aqi, "category": category, "color": color}
    return {"aqi": 500, "category": "Hazardous", "color": "#7e0023"}
