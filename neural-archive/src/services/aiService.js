/**
 * Service to handle OpenAI API interactions for categorization.
 */

const OPENAI_KEY = import.meta.env.VITE_OPENAI_KEY;

/**
 * Sends content to OpenAI for categorization.
 * @param {string} content - The text to categorize.
 * @returns {Promise<Object>} - The categorized data object.
 * @throws {Error} - Descriptive error for different failure states.
 */
export const categorizeWithAI = async (content) => {
    if (!OPENAI_KEY) {
        throw new Error("API_KEY_MISSING");
    }

    try {
        const res = await fetch('https://api.openai.com/v1/chat/completions', {
            method: 'POST',
            headers: { 
                'Content-Type': 'application/json', 
                'Authorization': `Bearer ${OPENAI_KEY}` 
            },
            body: JSON.stringify({
                model: "gpt-4o-mini",
                messages: [{
                    role: "system",
                    content: `Today is ${new Date().toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'numeric', day: 'numeric' })}. Categorize as: Event, Task, Contact, Grocery, Translation, Idea, Work, Health, Personal, Financial, Travel, or Journal. 
                    Rules:
                    1. INTELLIGENTLY INTERPRET slang/abbreviations.
                    2. Grocery: food/consumables.
                    3. Contact: phone, email, address, social handles.
                    4. Translation: translate to English if foreign.
                    5. Event: contains time/date.
                    6. Default: Task (if actionable) or Journal (if statement).
                    7. Extract "action_date" as YYYY-MM-DD.
                    8. Extract "action_time" as HH:mm.
                    9. PRIORITY: "High", "Medium", or "Low".
                    Return JSON: {category, summary, action_date, action_time, priority}`
                }, { role: "user", content: content }],
                response_format: { type: "json_object" }
            })
        });

        if (!res.ok) {
            const errorBody = await res.json().catch(() => ({}));
            if (res.status === 429) throw new Error("RATE_LIMIT_EXCEEDED");
            if (res.status === 401) throw new Error("INVALID_API_KEY");
            throw new Error(errorBody.error?.message || `API_ERROR_${res.status}`);
        }

        const aiRes = await res.json();
        const data = JSON.parse(aiRes.choices[0].message.content);
        
        // Validation to ensure essential fields exist
        return {
            category: data.category || "Task",
            summary: data.summary || content,
            action_date: data.action_date || "",
            action_time: data.action_time || "",
            priority: data.priority || "Medium",
            source: "OPENAI-API"
        };
    } catch (error) {
        console.error("AI service error:", error);
        throw error; // Re-throw for App.jsx to handle fallback
    }
};
