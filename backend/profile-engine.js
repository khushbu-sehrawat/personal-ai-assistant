
const {
    remember,
    recall,
    forget
} = require("./ai/memory-engine");

const PROFILE_KEY = "jarvis:user-profile";

function readProfile() {
    const savedMemory = recall(PROFILE_KEY);

    if (!savedMemory) return {};

    const rawValue =
        typeof savedMemory === "object" && savedMemory !== null
            ? savedMemory.memory_value
            : savedMemory;

    if (typeof rawValue === "string") {
        try {
            const parsed = JSON.parse(rawValue);

            return parsed &&
                typeof parsed === "object" &&
                !Array.isArray(parsed)
                ? parsed
                : {};
        } catch {
            return {};
        }
    }

    if (
        rawValue &&
        typeof rawValue === "object" &&
        !Array.isArray(rawValue)
    ) {
        return rawValue;
    }

    return {};
}

function saveProfile(profile) {
    if (
        !profile ||
        typeof profile !== "object" ||
        Array.isArray(profile)
    ) {
        throw new Error("Profile must be a valid object.");
    }

    remember(
        PROFILE_KEY,
        JSON.stringify(profile),
        "profile"
    );

    return profile;
}

function getUserProfile() {
    return readProfile();
}

function getProfileFact(key) {
    if (typeof key !== "string" || !key.trim()) {
        return null;
    }

    const profile = readProfile();
    return profile[key.trim()] ?? null;
}

function setProfileFact(key, value) {
    if (typeof key !== "string" || !key.trim()) {
        throw new Error("A valid profile key is required.");
    }

    const profile = readProfile();

    profile[key.trim()] = value;

    saveProfile(profile);

    return profile;
}

function updateUserProfile(updates) {
    if (
        !updates ||
        typeof updates !== "object" ||
        Array.isArray(updates)
    ) {
        throw new Error("Profile updates must be an object.");
    }

    const profile = readProfile();

    Object.assign(profile, updates);

    saveProfile(profile);

    return profile;
}

function deleteProfileFact(key) {
    if (typeof key !== "string" || !key.trim()) {
        return false;
    }

    const profile = readProfile();
    const normalizedKey = key.trim();

    if (!Object.prototype.hasOwnProperty.call(profile, normalizedKey)) {
        return false;
    }

    delete profile[normalizedKey];

    saveProfile(profile);

    return true;
}

function clearUserProfile() {
    forget(PROFILE_KEY);
    return true;
}

module.exports = {
    readProfile,
    saveProfile,
    getUserProfile,
    getProfileFact,
    setProfileFact,
    updateUserProfile,
    deleteProfileFact,
    clearUserProfile
};
