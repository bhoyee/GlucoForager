from datetime import datetime, date

from sqlalchemy import Boolean, Column, Date, DateTime, ForeignKey, Integer, JSON, String
from sqlalchemy.orm import relationship

from ..database import Base


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    public_id = Column(String, unique=True, index=True, nullable=True)
    email = Column(String, unique=True, index=True, nullable=False)
    hashed_password = Column(String, nullable=False)
    full_name = Column(String, nullable=True)
    gender = Column(String, nullable=True)
    country = Column(String, nullable=True)
    registered_platform = Column(String, nullable=True)
    registered_app_version = Column(String, nullable=True)
    registered_build_number = Column(String, nullable=True)
    registered_os_version = Column(String, nullable=True)
    registered_device_model = Column(String, nullable=True)
    subscription_tier = Column(String, default="free")
    trial_started_at = Column(DateTime, nullable=True)
    trial_ends_at = Column(DateTime, nullable=True)
    # No-card access window. Originally the "legacy grace" for users from the free era;
    # now also the 7-day welcome week every new signup gets.
    trial_grace_ends_at = Column(DateTime, nullable=True)
    welcome_reminder_email_at = Column(DateTime, nullable=True)
    welcome_ended_email_at = Column(DateTime, nullable=True)
    # "My targets" for glucose readings (mg/dL); NULL = ADA defaults (glucose_targets.py).
    glucose_target_premeal_low_mgdl = Column(Integer, nullable=True)
    glucose_target_premeal_high_mgdl = Column(Integer, nullable=True)
    glucose_target_postmeal_high_mgdl = Column(Integer, nullable=True)
    dunning_started_at = Column(DateTime, nullable=True)
    dunning_emails_sent = Column(Integer, nullable=False, default=0, server_default="0")
    last_dunning_email_at = Column(DateTime, nullable=True)
    dunning_opt_out = Column(Boolean, nullable=False, default=False, server_default="false")
    premium_access_blocked_at = Column(DateTime, nullable=True)
    premium_access_blocked_until = Column(DateTime, nullable=True)
    premium_access_blocked_reason = Column(String, nullable=True)
    suspended_at = Column(DateTime, nullable=True)
    suspended_reason = Column(String, nullable=True)
    deleted_at = Column(DateTime, nullable=True, index=True)
    deleted_by_admin_id = Column(Integer, ForeignKey("admin_users.id"), nullable=True, index=True)
    delete_reason = Column(String, nullable=True)
    last_active_at = Column(DateTime, nullable=True, index=True)
    created_at = Column(DateTime, default=datetime.utcnow)

    # Food profile (onboarding-driven). All fields are optional so existing users are not forced.
    blood_sugar_profile = Column(String, nullable=True)
    country_code = Column(String, nullable=True)
    # Detected country: one {"d": date, "c": code} per day for 30 days (never the IP itself),
    # and the phone's region setting. Used when country_code isn't set (services/geo_country.py).
    detected_countries = Column(JSON, nullable=True)
    phone_region = Column(String(2), nullable=True)
    country_prompt_count = Column(Integer, nullable=False, default=0, server_default="0")
    country_prompt_snoozed_until = Column(DateTime, nullable=True)
    preferred_cuisines = Column(JSON, nullable=True)
    meal_goals = Column(JSON, nullable=True)
    dietary_pattern = Column(String, nullable=True)
    allergens = Column(JSON, nullable=True)
    food_exclusions = Column(JSON, nullable=True)
    available_equipment = Column(JSON, nullable=True)
    cook_time_preference = Column(String, nullable=True)
    profile_completed = Column(Boolean, nullable=True)
    daily_carb_goal_g = Column(Integer, nullable=True)
    # Phone's offset from UTC in minutes (e.g. -300 for New York in winter), reported by
    # the app, so evening notifications arrive in the evening wherever the user is.
    utc_offset_minutes = Column(Integer, nullable=True)
    evening_summary_enabled = Column(Boolean, nullable=False, default=True, server_default="true")
    # The user's local date the last evening summary was handled, so it goes once a day.
    evening_summary_sent_on = Column(Date, nullable=True)
    # "How did you hear about us?" - asked once in the app (see app_region.HEARD_FROM_CHOICES).
    heard_from = Column(String(20), nullable=True)
    heard_from_other = Column(String(120), nullable=True)
    heard_from_at = Column(DateTime, nullable=True)

    searches = relationship("SearchLog", back_populates="user", cascade="all, delete-orphan")
    subscriptions = relationship("Subscription", back_populates="user")
    ai_requests = relationship("AIRequest", back_populates="user", cascade="all, delete-orphan")
    favorites = relationship("Favorite", back_populates="user", cascade="all, delete-orphan")
    meal_plans = relationship("MealPlan", back_populates="user", cascade="all, delete-orphan")
    shopping_items = relationship("ShoppingItem", back_populates="user", cascade="all, delete-orphan")


class SearchLog(Base):
    __tablename__ = "search_logs"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    device_id = Column(String, nullable=True, index=True)
    query = Column(String, nullable=False)
    executed_at = Column(Date, default=date.today)

    user = relationship("User", back_populates="searches")
