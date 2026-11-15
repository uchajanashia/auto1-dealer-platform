package ge.auto1.coreapi;

import java.util.Locale;

final class ContactEmail {
    private ContactEmail(){}
    static String normalize(String input,boolean required){
        String value=input==null?"":input.strip().toLowerCase(Locale.ROOT);
        if(value.isEmpty()&&!required)return value;
        if(value.length()>254||!value.matches("[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?\\.[a-z]{2,63}")||value.contains(".."))
            throw new ApiProblem(400,"VALIDATION_ERROR","Check the email address.");
        return value;
    }
}
